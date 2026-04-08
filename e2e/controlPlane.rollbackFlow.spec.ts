import { expect, test } from '@playwright/test';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { buildPilotAuthPersonas } from '../scripts/lib/pilotAuthPersonas.mjs';

import {
  adminEmail,
  bootstrapPassword,
  buildFamilyCode,
  governanceSiteCode,
  listMissingEnv,
  publicKey,
  runWithCleanup,
  serviceRoleKey,
  siteCode,
  supabaseUrl,
} from './controlPlane.shared';

type PackageFamilyRow = {
  id: string;
  active_package_id: string | null;
};

type KnowledgePackageRow = {
  id: string;
  family_id: string;
  package_status: string;
  supersedes_package_id: string | null;
};

type ReleaseProjectionRow = {
  id: string;
  package_id: string;
  runtime_key: string;
  release_status: string;
  rollback_projection_id: string | null;
  supersedes_projection_id: string | null;
  released_by: string | null;
  released_at: string | null;
};

type AuditEventRow = {
  entity_id: string;
  entity_type: string;
  event_type: string;
};

type RuntimeMarkerKeys = {
  entityKey: string;
  menuKey: string;
};

function normalizeSiteSlug(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
}

function buildPersonaEmail(prefix: string): string {
  return `${prefix}.${normalizeSiteSlug(siteCode)}@example.com`;
}

const qaReleaseEmail = buildPersonaEmail('qa.release');
const branchManagerEmail = buildPersonaEmail('branch.manager');
const branchOperatorEmail = buildPersonaEmail('branch.operator');
const smokeBundleType = 'ai_sop_runtime_bundle';

function createServiceClient() {
  return createClient(supabaseUrl, serviceRoleKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
      detectSessionInUrl: false,
    },
  });
}

async function createAuthenticatedClient(email: string) {
  const client = createClient(supabaseUrl, publicKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
      detectSessionInUrl: false,
    },
  });

  const { error } = await client.auth.signInWithPassword({
    email,
    password: bootstrapPassword,
  });

  if (error) {
    throw new Error(`Failed to sign in ${email}: ${error.message}`);
  }

  return client;
}

async function createAuthenticatedClientFromCandidates(emails: string[], label: string) {
  let lastErrorMessage = 'No sign-in attempts were made.';

  for (const email of emails) {
    try {
      return await createAuthenticatedClient(email);
    } catch (error) {
      lastErrorMessage = error instanceof Error ? error.message : String(error);
    }
  }

  throw new Error(`Failed to sign in ${label}: ${lastErrorMessage}`);
}

async function listExistingAuthUsers(adminClient: SupabaseClient) {
  const users: Array<{ id: string; email?: string | null }> = [];
  let page = 1;

  while (true) {
    const { data, error } = await adminClient.auth.admin.listUsers({
      page,
      perPage: 200,
    });

    if (error) {
      throw new Error(`Failed to list auth users: ${error.message}`);
    }

    users.push(...data.users.map((user) => ({ id: user.id, email: user.email ?? null })));

    if (data.users.length < 200) {
      return users;
    }

    page += 1;
  }
}

async function ensureAuthUsers(adminClient: SupabaseClient, emails: string[]) {
  const personas = buildPilotAuthPersonas({
    branchSiteCode: siteCode,
    governanceSiteCode,
  });
  const personasByEmail = new Map(personas.map((persona) => [persona.email.toLowerCase(), persona]));
  const existingUsers = await listExistingAuthUsers(adminClient);
  const existingByEmail = new Map(existingUsers.map((user) => [user.email?.toLowerCase(), user]));

  for (const email of emails) {
    const persona = personasByEmail.get(email.toLowerCase());
    if (!persona) {
      throw new Error(`Missing persona blueprint for ${email}`);
    }

    const payload = {
      email: persona.email,
      password: bootstrapPassword,
      email_confirm: true,
      app_metadata: persona.appMetadata,
      user_metadata: {
        display_name: persona.label,
      },
    };
    const existingUser = existingByEmail.get(email.toLowerCase());

    if (!existingUser) {
      const { error } = await adminClient.auth.admin.createUser(payload);
      if (error) {
        throw new Error(`Failed to create ${email}: ${error.message}`);
      }

      continue;
    }

    const { error } = await adminClient.auth.admin.updateUserById(existingUser.id, payload);
    if (error) {
      throw new Error(`Failed to update ${email}: ${error.message}`);
    }
  }
}

async function requireData<T>(promiseLike: PromiseLike<{ data: T | null; error: { message: string } | null }>, label: string) {
  const { data, error } = await promiseLike;
  if (error) {
    throw new Error(`${label}: ${error.message}`);
  }
  if (data == null) {
    throw new Error(`${label}: no data returned`);
  }
  return data;
}

async function seedFamily(client: SupabaseClient, runtimeKey: string, title: string) {
  return requireData<PackageFamilyRow>(
    client
      .from('package_families')
      .insert({
        family_code: buildFamilyCode(runtimeKey),
        canonical_name: `Rollback Coverage ${title}`,
        domain_type: 'rollback_runtime_coverage',
        owner_role: 'qa_release',
      })
      .select('id, active_package_id')
      .single(),
    `Seed package family for ${runtimeKey}`,
  );
}

async function seedPackage(client: SupabaseClient, options: {
  familyId: string;
  versionLabel: string;
  title: string;
  supersedesPackageId?: string | null;
}) {
  return requireData<KnowledgePackageRow>(
    client
      .from('knowledge_packages')
      .insert({
        family_id: options.familyId,
        version_label: options.versionLabel,
        title: options.title,
        objective: `Seeded rollback coverage package ${options.versionLabel}`,
        source_channel: 'human_authored',
        package_status: 'approved',
        risk_level: 'low',
        change_summary: `Seeded package ${options.versionLabel} for rollback coverage`,
        created_by: qaReleaseEmail,
        human_owner: qaReleaseEmail,
        supersedes_package_id: options.supersedesPackageId ?? null,
      })
      .select('id, family_id, package_status, supersedes_package_id')
      .single(),
    `Seed knowledge package ${options.versionLabel}`,
  );
}

async function seedProjection(client: SupabaseClient, options: {
  packageId: string;
  runtimeKey: string;
  label: string;
}) {
  return requireData<ReleaseProjectionRow>(
    client
      .from('release_projections')
      .insert({
        package_id: options.packageId,
        runtime_key: options.runtimeKey,
        bundle_type: smokeBundleType,
        bundle_snapshot: {
          source: 'playwright_control_plane_rollback_spec',
          label: options.label,
          runtime_key: options.runtimeKey,
          package_id: options.packageId,
        },
        release_status: 'pending_release',
      })
      .select('id, package_id, runtime_key, release_status, rollback_projection_id, supersedes_projection_id, released_by, released_at')
      .single(),
    `Seed release projection ${options.label}`,
  );
}

async function seedRuntimeMarkers(client: SupabaseClient, options: {
  packageId: string;
  projectionId: string;
  runtimeKey: string;
  label: string;
  markerKeys: RuntimeMarkerKeys;
}) {
  const specCode = `qs-${options.runtimeKey}-${options.label}`;

  await requireData(
    client
      .from('quality_specs')
      .insert({
        package_id: options.packageId,
        release_projection_id: options.projectionId,
        runtime_key: options.runtimeKey,
        spec_code: specCode,
        applies_to_type: 'menu_item',
        applies_to_key: options.markerKeys.entityKey,
        control_domain: 'thermal_control',
        parameter_name: 'hot_hold_temp_min_c',
        target_min: 60,
        unit: 'c',
        sampling_method: 'thermometer',
        test_frequency: 'hourly',
        disposition_rule: 'Reject the release if temperature is below the minimum.',
        is_release_blocker: true,
        market_scope: 'th',
        notes: `Rollback coverage marker for ${options.label}`,
      })
      .select('id')
      .single(),
    `Seed quality spec marker ${options.label}`,
  );

  await requireData(
    client
      .from('allergen_matrix')
      .insert({
        package_id: options.packageId,
        release_projection_id: options.projectionId,
        entity_type: 'menu_item',
        entity_key: options.markerKeys.entityKey,
        market_profile: 'th',
        allergen_code: 'milk',
        declaration_type: 'contains',
        source_component: `Rollback coverage marker ${options.label}`,
        cross_contact_control: 'Dedicated ladle and sealed prep vessel',
        label_statement: `Contains milk (${options.label})`,
        verification_required: true,
      })
      .select('id')
      .single(),
    `Seed allergen marker ${options.label}`,
  );

  await requireData(
    client
      .from('delivery_profiles')
      .insert({
        package_id: options.packageId,
        release_projection_id: options.projectionId,
        menu_key: options.markerKeys.menuKey,
        dispatch_window_min: 15,
        delivery_hold_limit_min: 30,
        hot_hold_temp_min_c: 60,
        packaging_type: 'sealed_bowl',
        seal_type: 'tamper_evident',
        decay_model_notes: `Rollback coverage marker ${options.label}`,
        delayed_rider_action: 'Discard after the hold limit is exceeded',
      })
      .select('id')
      .single(),
    `Seed delivery profile marker ${options.label}`,
  );
}

async function getProjection(client: SupabaseClient, projectionId: string) {
  return requireData<ReleaseProjectionRow>(
    client
      .from('release_projections')
      .select('id, package_id, runtime_key, release_status, rollback_projection_id, supersedes_projection_id, released_by, released_at')
      .eq('id', projectionId)
      .single(),
    `Load release projection ${projectionId}`,
  );
}

async function getPackage(client: SupabaseClient, packageId: string) {
  return requireData<KnowledgePackageRow>(
    client
      .from('knowledge_packages')
      .select('id, family_id, package_status, supersedes_package_id')
      .eq('id', packageId)
      .single(),
    `Load knowledge package ${packageId}`,
  );
}

async function getFamily(client: SupabaseClient, familyId: string) {
  return requireData<PackageFamilyRow>(
    client
      .from('package_families')
      .select('id, active_package_id')
      .eq('id', familyId)
      .single(),
    `Load package family ${familyId}`,
  );
}

async function listRuntimeProjections(client: SupabaseClient, runtimeKey: string) {
  return requireData<ReleaseProjectionRow[]>(
    client
      .from('release_projections')
      .select('id, package_id, runtime_key, release_status, rollback_projection_id, supersedes_projection_id, released_by, released_at')
      .eq('runtime_key', runtimeKey)
      .order('created_at', { ascending: true }),
    `List release projections for ${runtimeKey}`,
  );
}

async function listAuditEvents(client: SupabaseClient, entityIds: string[], eventTypes: string[]) {
  return requireData<AuditEventRow[]>(
    client
      .from('audit_events')
      .select('entity_id, entity_type, event_type')
      .in('entity_id', entityIds)
      .in('event_type', eventTypes),
    `List audit events for ${entityIds.join(', ')}`,
  );
}

async function listVisibleProjectionIdsByRuntime(branchClient: SupabaseClient, runtimeKey: string) {
  const rows = await requireData<{ id: string }[]>(
    branchClient
      .from('live_release_projections')
      .select('id')
      .eq('runtime_key', runtimeKey),
    `List live release projections for ${runtimeKey}`,
  );

  return rows.map((row) => row.id);
}

async function listVisibleArtifactProjectionIds(branchClient: SupabaseClient, runtimeKey: string, markerKeys: RuntimeMarkerKeys) {
  const qualityRows = await requireData<{ release_projection_id: string | null }[]>(
    branchClient
      .from('quality_specs')
      .select('release_projection_id')
      .eq('runtime_key', runtimeKey),
    `List visible quality specs for ${runtimeKey}`,
  );

  const allergenRows = await requireData<{ release_projection_id: string | null }[]>(
    branchClient
      .from('allergen_matrix')
      .select('release_projection_id')
      .eq('entity_key', markerKeys.entityKey)
      .eq('market_profile', 'th'),
    `List visible allergen rows for ${runtimeKey}`,
  );

  const deliveryRows = await requireData<{ release_projection_id: string | null }[]>(
    branchClient
      .from('delivery_profiles')
      .select('release_projection_id')
      .eq('menu_key', markerKeys.menuKey),
    `List visible delivery profiles for ${runtimeKey}`,
  );

  return {
    qualityProjectionIds: qualityRows.map((row) => row.release_projection_id).filter((value): value is string => Boolean(value)),
    allergenProjectionIds: allergenRows.map((row) => row.release_projection_id).filter((value): value is string => Boolean(value)),
    deliveryProjectionIds: deliveryRows.map((row) => row.release_projection_id).filter((value): value is string => Boolean(value)),
  };
}

test.describe('Release projection rollback live coverage', () => {
  test('covers role guards, rollback restore, runtime visibility, re-activation, and explicit target validation', async () => {
    const missingEnv = listMissingEnv();
    test.skip(missingEnv.length > 0, `Missing required env for live rollback coverage: ${missingEnv.join(', ')}`);

    const seedToken = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
    const track1Runtime = `control-plane-rollback-track-1-${seedToken}`;
    const track2Runtime = `control-plane-rollback-track-2-${seedToken}`;
    const invalidRuntime = `control-plane-rollback-track-x-${seedToken}`;
    const track1Markers = {
      entityKey: `${track1Runtime}-menu`,
      menuKey: `${track1Runtime}-menu`,
    };
    const track2Markers = {
      entityKey: `${track2Runtime}-menu`,
      menuKey: `${track2Runtime}-menu`,
    };

    await runWithCleanup([track1Runtime, track2Runtime, invalidRuntime], async () => {
      const serviceClient = createServiceClient();
      await ensureAuthUsers(serviceClient, [adminEmail, branchManagerEmail, branchOperatorEmail]);
      const releaseAuthorityClient = await createAuthenticatedClient(adminEmail);
      const branchManagerClient = await createAuthenticatedClientFromCandidates(
        [branchManagerEmail, branchOperatorEmail],
        'non-release runtime client',
      );

      const track1Family = await seedFamily(serviceClient, track1Runtime, 'Track 1');
      const track1PackageA = await seedPackage(serviceClient, {
        familyId: track1Family.id,
        versionLabel: 'A1',
        title: 'Rollback Coverage Track 1 A1',
      });
      const track1ProjectionA = await seedProjection(serviceClient, {
        packageId: track1PackageA.id,
        runtimeKey: track1Runtime,
        label: 'a1',
      });
      await seedRuntimeMarkers(serviceClient, {
        packageId: track1PackageA.id,
        projectionId: track1ProjectionA.id,
        runtimeKey: track1Runtime,
        label: 'a1',
        markerKeys: track1Markers,
      });

      const track1PackageB = await seedPackage(serviceClient, {
        familyId: track1Family.id,
        versionLabel: 'B1',
        title: 'Rollback Coverage Track 1 B1',
        supersedesPackageId: track1PackageA.id,
      });
      const track1ProjectionB = await seedProjection(serviceClient, {
        packageId: track1PackageB.id,
        runtimeKey: track1Runtime,
        label: 'b1',
      });
      await seedRuntimeMarkers(serviceClient, {
        packageId: track1PackageB.id,
        projectionId: track1ProjectionB.id,
        runtimeKey: track1Runtime,
        label: 'b1',
        markerKeys: track1Markers,
      });

      await requireData(
        releaseAuthorityClient.rpc('activate_release_projection', {
          p_projection_id: track1ProjectionA.id,
          p_actor: 'playwright-rollback-seed-a1',
          p_allow_high_risk: false,
        }),
        'Activate track 1 projection A1',
      );
      await requireData(
        releaseAuthorityClient.rpc('activate_release_projection', {
          p_projection_id: track1ProjectionB.id,
          p_actor: 'playwright-rollback-seed-b1',
          p_allow_high_risk: false,
        }),
        'Activate track 1 projection B1',
      );

      const track1SeededB = await getProjection(serviceClient, track1ProjectionB.id);
      const track1InitialReleaseAt = track1SeededB.released_at;
      expect(track1SeededB.release_status).toBe('active');
      expect(track1SeededB.supersedes_projection_id).toBe(track1ProjectionA.id);
      expect(track1InitialReleaseAt).not.toBeNull();

      const track2Family = await seedFamily(serviceClient, track2Runtime, 'Track 2');
      const track2PackageA = await seedPackage(serviceClient, {
        familyId: track2Family.id,
        versionLabel: 'A2',
        title: 'Rollback Coverage Track 2 A2',
      });
      const track2ProjectionA = await seedProjection(serviceClient, {
        packageId: track2PackageA.id,
        runtimeKey: track2Runtime,
        label: 'a2',
      });
      await seedRuntimeMarkers(serviceClient, {
        packageId: track2PackageA.id,
        projectionId: track2ProjectionA.id,
        runtimeKey: track2Runtime,
        label: 'a2',
        markerKeys: track2Markers,
      });

      const track2PackageB = await seedPackage(serviceClient, {
        familyId: track2Family.id,
        versionLabel: 'B2',
        title: 'Rollback Coverage Track 2 B2',
        supersedesPackageId: track2PackageA.id,
      });
      const track2ProjectionB = await seedProjection(serviceClient, {
        packageId: track2PackageB.id,
        runtimeKey: track2Runtime,
        label: 'b2',
      });
      await seedRuntimeMarkers(serviceClient, {
        packageId: track2PackageB.id,
        projectionId: track2ProjectionB.id,
        runtimeKey: track2Runtime,
        label: 'b2',
        markerKeys: track2Markers,
      });

      const track2PackageC = await seedPackage(serviceClient, {
        familyId: track2Family.id,
        versionLabel: 'C2',
        title: 'Rollback Coverage Track 2 C2',
        supersedesPackageId: track2PackageB.id,
      });
      const track2ProjectionC = await seedProjection(serviceClient, {
        packageId: track2PackageC.id,
        runtimeKey: track2Runtime,
        label: 'c2',
      });
      await seedRuntimeMarkers(serviceClient, {
        packageId: track2PackageC.id,
        projectionId: track2ProjectionC.id,
        runtimeKey: track2Runtime,
        label: 'c2',
        markerKeys: track2Markers,
      });

      await requireData(
        releaseAuthorityClient.rpc('activate_release_projection', {
          p_projection_id: track2ProjectionA.id,
          p_actor: 'playwright-rollback-seed-a2',
          p_allow_high_risk: false,
        }),
        'Activate track 2 projection A2',
      );
      await requireData(
        releaseAuthorityClient.rpc('activate_release_projection', {
          p_projection_id: track2ProjectionB.id,
          p_actor: 'playwright-rollback-seed-b2',
          p_allow_high_risk: false,
        }),
        'Activate track 2 projection B2',
      );
      await requireData(
        releaseAuthorityClient.rpc('rollback_release_projection', {
          p_projection_id: track2ProjectionB.id,
          p_actor: 'playwright-rollback-seed-b2-rollback',
        }),
        'Rollback track 2 projection B2 to A2',
      );
      await requireData(
        releaseAuthorityClient.rpc('activate_release_projection', {
          p_projection_id: track2ProjectionC.id,
          p_actor: 'playwright-rollback-seed-c2',
          p_allow_high_risk: false,
        }),
        'Activate track 2 projection C2',
      );

      const invalidFamily = await seedFamily(serviceClient, invalidRuntime, 'Invalid Target');
      const invalidPackage = await seedPackage(serviceClient, {
        familyId: invalidFamily.id,
        versionLabel: 'X1',
        title: 'Rollback Coverage Invalid Target X1',
      });
      const invalidProjection = await seedProjection(serviceClient, {
        packageId: invalidPackage.id,
        runtimeKey: invalidRuntime,
        label: 'x1',
      });

      const preRollbackEvents = await listAuditEvents(
        serviceClient,
        [track1ProjectionA.id, track1ProjectionB.id, track1PackageA.id],
        ['projection_rolled_back', 'projection_restored_from_rollback', 'package_restored_from_rollback'],
      );
      expect(preRollbackEvents).toHaveLength(0);

      const blockedRollback = await branchManagerClient.rpc('rollback_release_projection', {
        p_projection_id: track1ProjectionB.id,
        p_actor: 'playwright-rollback-non-release',
      });
      expect(blockedRollback.error?.message ?? '').toContain('not allowed to rollback');

      const track1AfterBlockedB = await getProjection(serviceClient, track1ProjectionB.id);
      const track1AfterBlockedA = await getProjection(serviceClient, track1ProjectionA.id);
      const track1FamilyAfterBlocked = await getFamily(serviceClient, track1Family.id);
      expect(track1AfterBlockedB.release_status).toBe('active');
      expect(track1AfterBlockedA.release_status).toBe('superseded');
      expect(track1FamilyAfterBlocked.active_package_id).toBe(track1PackageB.id);
      expect(
        await listAuditEvents(
          serviceClient,
          [track1ProjectionA.id, track1ProjectionB.id, track1PackageA.id],
          ['projection_rolled_back', 'projection_restored_from_rollback', 'package_restored_from_rollback'],
        ),
      ).toHaveLength(0);

      const rollbackTrack1TargetId = await requireData<string>(
        releaseAuthorityClient.rpc('rollback_release_projection', {
          p_projection_id: track1ProjectionB.id,
          p_actor: 'playwright-rollback-track1',
        }),
        'Rollback track 1 projection B1',
      );
      expect(rollbackTrack1TargetId).toBe(track1ProjectionA.id);

      const track1AfterRollbackA = await getProjection(serviceClient, track1ProjectionA.id);
      const track1AfterRollbackB = await getProjection(serviceClient, track1ProjectionB.id);
      const track1FamilyAfterRollback = await getFamily(serviceClient, track1Family.id);
      const track1PackageAfterRollback = await getPackage(serviceClient, track1PackageA.id);
      const track1RuntimeStateAfterRollback = await listRuntimeProjections(serviceClient, track1Runtime);

      expect(track1AfterRollbackB.release_status).toBe('rolled_back');
      expect(track1AfterRollbackB.rollback_projection_id).toBe(track1ProjectionA.id);
      expect(track1AfterRollbackA.release_status).toBe('active');
      expect(track1AfterRollbackA.rollback_projection_id).toBeNull();
      expect(track1RuntimeStateAfterRollback.filter((projection) => projection.release_status === 'active')).toHaveLength(1);
      expect(track1RuntimeStateAfterRollback.find((projection) => projection.release_status === 'active')?.id).toBe(track1ProjectionA.id);
      expect(track1FamilyAfterRollback.active_package_id).toBe(track1PackageA.id);
      expect(track1PackageAfterRollback.package_status).toBe('released');

      const rollbackEventsTrack1 = await listAuditEvents(
        serviceClient,
        [track1ProjectionA.id, track1ProjectionB.id, track1PackageA.id],
        ['projection_rolled_back', 'projection_restored_from_rollback', 'package_restored_from_rollback'],
      );
      expect(rollbackEventsTrack1.some((event) => event.entity_id === track1ProjectionB.id && event.event_type === 'projection_rolled_back')).toBeTruthy();
      expect(rollbackEventsTrack1.some((event) => event.entity_id === track1ProjectionA.id && event.event_type === 'projection_restored_from_rollback')).toBeTruthy();
      expect(rollbackEventsTrack1.some((event) => event.entity_id === track1PackageA.id && event.event_type === 'package_restored_from_rollback')).toBeTruthy();

      const branchVisibleLiveProjectionIds = await listVisibleProjectionIdsByRuntime(branchManagerClient, track1Runtime);
      expect(branchVisibleLiveProjectionIds).toEqual([track1ProjectionA.id]);

      const branchVisibleArtifacts = await listVisibleArtifactProjectionIds(branchManagerClient, track1Runtime, track1Markers);
      expect(branchVisibleArtifacts.qualityProjectionIds).toEqual([track1ProjectionA.id]);
      expect(branchVisibleArtifacts.allergenProjectionIds).toEqual([track1ProjectionA.id]);
      expect(branchVisibleArtifacts.deliveryProjectionIds).toEqual([track1ProjectionA.id]);

      const branchVisibleAuditEvents = await requireData<{ id: string }[]>(
        branchManagerClient
          .from('audit_events')
          .select('id')
          .in('entity_id', [track1ProjectionA.id, track1ProjectionB.id, track1PackageA.id]),
        'List branch-visible audit events after rollback',
      );
      expect(branchVisibleAuditEvents).toHaveLength(0);

      const reactivatedTrack1Id = await requireData<string>(
        releaseAuthorityClient.rpc('activate_release_projection', {
          p_projection_id: track1ProjectionB.id,
          p_actor: 'playwright-reactivate-track1',
          p_allow_high_risk: false,
        }),
        'Re-activate track 1 projection B1',
      );
      expect(reactivatedTrack1Id).toBe(track1ProjectionB.id);

      const track1AfterReactivateB = await getProjection(serviceClient, track1ProjectionB.id);
      const track1AfterReactivateA = await getProjection(serviceClient, track1ProjectionA.id);
      const track1FamilyAfterReactivate = await getFamily(serviceClient, track1Family.id);
      const track1PackageBAfterReactivate = await getPackage(serviceClient, track1PackageB.id);
      expect(track1AfterReactivateB.release_status).toBe('active');
      expect(track1AfterReactivateB.rollback_projection_id).toBeNull();
      expect(track1AfterReactivateA.release_status).toBe('superseded');
      expect(track1FamilyAfterReactivate.active_package_id).toBe(track1PackageB.id);
      expect(track1PackageBAfterReactivate.package_status).toBe('released');
      expect(track1AfterReactivateB.released_at).not.toBeNull();
      expect(track1InitialReleaseAt).not.toBeNull();
      expect(new Date(track1AfterReactivateB.released_at ?? 0).getTime()).toBeGreaterThan(new Date(track1InitialReleaseAt ?? 0).getTime());

      const reactivationEventsTrack1 = await listAuditEvents(
        serviceClient,
        [track1ProjectionA.id, track1ProjectionB.id, track1PackageB.id],
        ['projection_superseded', 'projection_activated', 'package_released'],
      );
      expect(reactivationEventsTrack1.some((event) => event.entity_id === track1ProjectionA.id && event.event_type === 'projection_superseded')).toBeTruthy();
      expect(reactivationEventsTrack1.some((event) => event.entity_id === track1ProjectionB.id && event.event_type === 'projection_activated')).toBeTruthy();
      expect(reactivationEventsTrack1.some((event) => event.entity_id === track1PackageB.id && event.event_type === 'package_released')).toBeTruthy();

      const track2BeforeExplicitRollbackA = await getProjection(serviceClient, track2ProjectionA.id);
      const track2BeforeExplicitRollbackB = await getProjection(serviceClient, track2ProjectionB.id);
      const track2BeforeExplicitRollbackC = await getProjection(serviceClient, track2ProjectionC.id);
      expect(track2BeforeExplicitRollbackA.release_status).toBe('superseded');
      expect(track2BeforeExplicitRollbackB.release_status).toBe('rolled_back');
      expect(track2BeforeExplicitRollbackC.release_status).toBe('active');

      const explicitRollbackTargetId = await requireData<string>(
        releaseAuthorityClient.rpc('rollback_release_projection', {
          p_projection_id: track2ProjectionC.id,
          p_actor: 'playwright-rollback-track2',
          p_target_projection_id: track2ProjectionB.id,
        }),
        'Rollback track 2 projection C2 to explicit target B2',
      );
      expect(explicitRollbackTargetId).toBe(track2ProjectionB.id);

      const track2AfterRollbackB = await getProjection(serviceClient, track2ProjectionB.id);
      const track2AfterRollbackC = await getProjection(serviceClient, track2ProjectionC.id);
      const track2FamilyAfterRollback = await getFamily(serviceClient, track2Family.id);
      const track2PackageAfterRollback = await getPackage(serviceClient, track2PackageB.id);
      const track2RuntimeStateAfterRollback = await listRuntimeProjections(serviceClient, track2Runtime);

      expect(track2AfterRollbackC.release_status).toBe('rolled_back');
      expect(track2AfterRollbackC.rollback_projection_id).toBe(track2ProjectionB.id);
      expect(track2AfterRollbackB.release_status).toBe('active');
      expect(track2AfterRollbackB.rollback_projection_id).toBeNull();
      expect(track2RuntimeStateAfterRollback.filter((projection) => projection.release_status === 'active')).toHaveLength(1);
      expect(track2RuntimeStateAfterRollback.find((projection) => projection.release_status === 'active')?.id).toBe(track2ProjectionB.id);
      expect(track2FamilyAfterRollback.active_package_id).toBe(track2PackageB.id);
      expect(track2PackageAfterRollback.package_status).toBe('released');

      const rollbackEventsTrack2 = await listAuditEvents(
        serviceClient,
        [track2ProjectionB.id, track2ProjectionC.id, track2PackageB.id],
        ['projection_rolled_back', 'projection_restored_from_rollback', 'package_restored_from_rollback'],
      );
      expect(rollbackEventsTrack2.some((event) => event.entity_id === track2ProjectionC.id && event.event_type === 'projection_rolled_back')).toBeTruthy();
      expect(rollbackEventsTrack2.some((event) => event.entity_id === track2ProjectionB.id && event.event_type === 'projection_restored_from_rollback')).toBeTruthy();
      expect(rollbackEventsTrack2.some((event) => event.entity_id === track2PackageB.id && event.event_type === 'package_restored_from_rollback')).toBeTruthy();

      const rollbackEventCountBeforeMismatch = (
        await listAuditEvents(serviceClient, [track1ProjectionB.id, invalidProjection.id], ['projection_rolled_back'])
      ).length;
      const runtimeMismatchRollback = await releaseAuthorityClient.rpc('rollback_release_projection', {
        p_projection_id: track1ProjectionB.id,
        p_actor: 'playwright-rollback-runtime-mismatch',
        p_target_projection_id: invalidProjection.id,
      });
      expect(runtimeMismatchRollback.error?.message ?? '').toContain('runtime_key');

      const track1AfterMismatch = await getProjection(serviceClient, track1ProjectionB.id);
      const invalidProjectionAfterMismatch = await getProjection(serviceClient, invalidProjection.id);
      const track1FamilyAfterMismatch = await getFamily(serviceClient, track1Family.id);
      expect(track1AfterMismatch.release_status).toBe('active');
      expect(invalidProjectionAfterMismatch.release_status).toBe('pending_release');
      expect(track1FamilyAfterMismatch.active_package_id).toBe(track1PackageB.id);
      expect((await listAuditEvents(serviceClient, [track1ProjectionB.id, invalidProjection.id], ['projection_rolled_back'])).length).toBe(rollbackEventCountBeforeMismatch);
    });
  });
});