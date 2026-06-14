# Requirements Document

## Introduction

เอกสารนี้กำหนด requirements สำหรับ **Security & Access Federation (Module C12)** ซึ่งเป็น centralized access-federation layer ของระบบ Thai Curry Cloud Kitchen (TCCK) — module ที่เป็น governed source of truth ว่า "ผู้ใช้คนใดมี role อะไร ที่ site ใดบ้าง" และเป็นต้นทางที่ projection ออกไปเป็น JWT `app_metadata.roles` และ `app_metadata.site_codes` ที่ทุก module ในระบบใช้ตัดสิน access ผ่าน RLS

C12 ต้องสอดคล้องกับ auth model ที่มีอยู่แล้วใน codebase อย่างเคร่งครัด:
- JWT claims อยู่ที่ `app_metadata.roles` (array) และ `app_metadata.site_codes` (array)
- Helper SQL functions ที่มีอยู่: `public.current_app_roles()`, `public.current_site_codes()`, `public.has_any_app_role(text[])`, `public.has_site_access(text)`, `public.is_governance_role()`, `public.resolve_actor()`
- RLS policies ทั่วทั้งระบบถูก gate ด้วย `TO authenticated` และเรียก helper เหล่านี้

C12 ทำหน้าที่เป็น layer ที่ "บริหารจัดการ" claims เหล่านั้นอย่างมี governance แทนที่จะแก้ `app_metadata` ตรง ๆ แบบ manual โดย:
- Manage mapping ระหว่าง `auth.users` กับ roles และ site_codes (Grant) ที่ projection ไปเป็น `app_metadata`
- Validate site_code ทุกตัวกับ A1 (Module Enterprise Structure & Topology) ผ่าน `public.get_active_site_codes()` ซึ่ง A1 export ไว้เป็น RLS realm boundary สำหรับ C12 โดยเฉพาะ
- กำหนด role definitions และ role→permission capability matrix
- รองรับ access review / recertification, separation-of-duties, deactivation cascades, append-only audit trail, และ effective-access resolution สำหรับ downstream modules

A1 เป็น canonical source ของ valid sites/realms — C12 ไม่นิยาม site_code เอง แต่ consume จาก A1

## Glossary

- **Access_Federation_Manager**: module หลัก (C12) ที่จัดการ role definitions, grants, access reviews, audit และ effective-access resolution
- **Principal**: ผู้ใช้หนึ่งคนที่ identity อ้างถึง `auth.users.id` — เป็น subject ที่ได้รับ grant
- **App_Role**: role ที่กำหนดสิทธิ์ในระบบ TCCK แบ่งเป็น Governance_Role และ Branch_Role และรวม role พิเศษสำหรับจัดการ C12 (security_admin)
- **Governance_Role**: roles ที่เห็นข้อมูลข้ามทุก site ได้แก่ admin, operations, finance, executive_owner
- **Branch_Role**: roles ที่เห็นเฉพาะ site ตาม site_codes ได้แก่ branch_manager, branch_operator
- **Security_Admin_Role**: role พิเศษ (security_admin) ที่ได้รับมอบหมายให้จัดการ grant ภายใน C12 — ถือเป็น subset ของ governance authority สำหรับงาน access management โดยเฉพาะ
- **Resource_Class**: หมวดของทรัพยากรที่ capability matrix อ้างถึง เช่น enterprise_structure, knowledge_package, production_batch, release_projection, audit_event, access_grant
- **Capability_Matrix**: ตารางที่ map App_Role → Resource_Class → permission level (none, read, write) ที่กำหนดว่าแต่ละ role ทำอะไรได้กับ resource class ใด
- **Access_Grant**: record ที่ผูก Principal กับ App_Role และ (ถ้าเป็น Branch_Role) ผูกกับ Site_Code หนึ่งตัว พร้อมสถานะ active/revoked — เป็นหน่วยที่ projection ไปเป็น app_metadata
- **Site_Code**: unique identifier ของ Location จาก A1 (format {CITY}-{AREA}-{SEQ} เช่น BKK-SILOM-01) ใช้เป็น RLS realm boundary
- **Active_Site_Code**: site_code ที่ปรากฏใน A1 view/RPC `public.get_active_site_codes()` (Location ที่ is_active = true) — เป็น canonical set ของ site ที่ grant ได้
- **App_Metadata_Projection**: ผลรวมของ active Access_Grant ของ Principal หนึ่งคนที่ render ออกเป็น `app_metadata.roles` และ `app_metadata.site_codes` สำหรับ JWT
- **Effective_Access**: ชุด roles และ site_codes ที่มีผลจริงของ Principal หนึ่งคน ณ เวลาปัจจุบัน คำนวณจาก active grants ที่ผ่าน validation
- **Access_Review**: รอบการ re-certification ที่ reviewer ยืนยันว่าแต่ละ Access_Grant ยังถูกต้องและจำเป็น
- **Access_Review_Decision**: ผลการตัดสินต่อ grant หนึ่งใน Access_Review ได้แก่ certified (คงไว้) หรือ revoked (ถอน)
- **Separation_Of_Duties**: หลักการที่ผู้ร้องขอ/สร้าง grant ต้องไม่ใช่คนเดียวกับผู้อนุมัติ grant เดียวกัน
- **Grant_Request**: คำขอสร้าง grant ที่อยู่ในสถานะ pending จนกว่าจะมีผู้อนุมัติคนละคนกับผู้ร้องขอ
- **Federation_Audit_Log**: append-only audit table ที่บันทึกทุก event ของ grant/revoke/role-change/review
- **Least_Privilege**: หลักการที่ Principal ควรได้รับเฉพาะ role และ site_codes ที่จำเป็นต่อหน้าที่เท่านั้น

## Requirements

### Requirement 1: Role Definitions and Capability Matrix

**User Story:** As a security admin, I want a canonical registry of app roles and a role-to-permission capability matrix, so that every module shares one consistent definition of what each role can do with each resource class.

#### Acceptance Criteria

1. THE Access_Federation_Manager SHALL maintain an App_Role registry where each role record contains role_key (one of: admin, operations, finance, executive_owner, branch_manager, branch_operator, security_admin), role_category (one of: governance, branch, security), display_name (1–100 characters), and is_active status
2. THE Access_Federation_Manager SHALL maintain a Capability_Matrix where each entry maps a role_key to a Resource_Class (one of: enterprise_structure, knowledge_package, production_batch, release_projection, audit_event, access_grant) with a permission_level of none, read, or write
3. THE Access_Federation_Manager SHALL enforce uniqueness of (role_key, resource_class) in the Capability_Matrix — IF a duplicate (role_key, resource_class) entry is submitted, THEN THE Access_Federation_Manager SHALL reject the entry and return an error indicating the mapping already exists
4. WHEN a Security_Admin_Role user queries the Capability_Matrix for a role_key, THE Access_Federation_Manager SHALL return the permission_level for every Resource_Class, defaulting any unspecified Resource_Class to none
5. WHERE a role_key has role_category = branch, THE Access_Federation_Manager SHALL set the Capability_Matrix permission_level to none for the access_grant Resource_Class, SHALL restrict write permission to site-scoped Resource_Classes only, and SHALL allow at most read permission on non-site-scoped Resource_Classes other than access_grant
6. THE Access_Federation_Manager SHALL align governance role definitions with the existing TCCK auth model in which admin, operations, finance, and executive_owner are recognized by `public.is_governance_role()` and `public.has_any_app_role()`

### Requirement 2: User-Role-Site Grant Management

**User Story:** As a security admin, I want to grant and revoke roles and site access to users in a governed way, so that access is centrally managed instead of editing JWT app_metadata manually.

#### Acceptance Criteria

1. WHEN a Security_Admin_Role user creates an Access_Grant, THE Access_Federation_Manager SHALL require principal_id (a valid existing `auth.users.id`), role_key (an active App_Role), and SHALL require a site_code WHERE the role_key has role_category = branch
2. IF the role_key has role_category = governance OR role_category = security AND a site_code is supplied, THEN THE Access_Federation_Manager SHALL reject the grant and return an error indicating governance and security roles are not site-scoped
3. WHEN a valid Access_Grant is created, THE Access_Federation_Manager SHALL persist the grant with a generated UUID, status set to active, granted_by (resolved via `public.resolve_actor()`), and granted_at timestamp
4. THE Access_Federation_Manager SHALL enforce uniqueness of the active grant tuple — IF an active Access_Grant already exists for the same (principal_id, role_key, site_code) where site_code may be null for non-branch roles, THEN THE Access_Federation_Manager SHALL reject the creation and return an error indicating the grant already exists
5. WHEN a Security_Admin_Role user revokes an Access_Grant, THE Access_Federation_Manager SHALL set status to revoked, set revoked_by and revoked_at, and SHALL exclude the grant from the principal's App_Metadata_Projection
6. THE Access_Federation_Manager SHALL apply Least_Privilege by creating each Access_Grant with status active for exactly one role_key and at most one site_code, requiring separate grants for additional roles or sites

### Requirement 3: Site Code Validation Against A1

**User Story:** As a security admin, I want site grants validated against the enterprise structure, so that no user is granted access to a site_code that does not exist or is inactive in A1.

#### Acceptance Criteria

1. WHEN a branch-scoped Access_Grant is created or reactivated, THE Access_Federation_Manager SHALL validate that the supplied site_code is present in the set returned by A1 function `public.get_active_site_codes()`
2. IF the supplied site_code is not present in `public.get_active_site_codes()`, THEN THE Access_Federation_Manager SHALL reject the grant and return an error indicating the site_code is unknown or inactive in the enterprise structure
3. THE Access_Federation_Manager SHALL treat the output of `public.get_active_site_codes()` as the canonical source of valid Site_Codes and SHALL NOT maintain an independent list of site_codes
4. WHEN A1 reports a site_code as no longer active (absent from `public.get_active_site_codes()`), THE Access_Federation_Manager SHALL flag every existing active Access_Grant referencing that site_code as requiring revocation review without automatically revoking it, WHILE continuing to reject any newly submitted grant for that site_code per criterion 3.2
5. WHERE a grant references a site_code with location_type that the role_key is not permitted to operate in per the Capability_Matrix, THE Access_Federation_Manager SHALL reject the grant and return an error indicating the role is not valid for that location type

### Requirement 4: App Metadata Projection

**User Story:** As a downstream module, I want a user's JWT app_metadata to be a faithful projection of their active grants, so that RLS decisions based on app_metadata.roles and app_metadata.site_codes are always consistent with C12.

#### Acceptance Criteria

1. WHEN the set of active Access_Grants for a Principal changes (grant created, revoked, or reactivated), THE Access_Federation_Manager SHALL recompute the App_Metadata_Projection for that Principal
2. THE Access_Federation_Manager SHALL compute `app_metadata.roles` as the distinct set of role_keys from the Principal's active Access_Grants
3. THE Access_Federation_Manager SHALL compute `app_metadata.site_codes` as the distinct set of site_codes from the Principal's active branch-scoped Access_Grants
4. THE Access_Federation_Manager SHALL exclude grants with status revoked from the App_Metadata_Projection
5. WHEN the App_Metadata_Projection is recomputed, THE Access_Federation_Manager SHALL record a Federation_Audit_Log entry capturing the resulting roles and site_codes for the Principal
6. THE Access_Federation_Manager SHALL produce an App_Metadata_Projection whose roles and site_codes are compatible with the existing helper functions `public.current_app_roles()` and `public.current_site_codes()` which read `app_metadata.roles` and `app_metadata.site_codes`
7. THE Access_Federation_Manager SHALL NOT include in `app_metadata.site_codes` any site_code derived from a grant that is not branch-scoped — governance and security roles contribute role_keys only and SHALL never contribute site_codes to the App_Metadata_Projection
8. IF recomputation of the App_Metadata_Projection fails due to a database error or resource constraint, THEN THE Access_Federation_Manager SHALL continue operating using the last successfully computed projection (stale projection) and SHALL record a Federation_Audit_Log entry indicating the recomputation failure

### Requirement 5: Effective Access Resolution

**User Story:** As a downstream module developer, I want a single function to resolve the effective roles and site_codes of the current user, so that all modules resolve access consistently from C12.

#### Acceptance Criteria

1. WHEN an authenticated Principal requests effective access resolution, THE Access_Federation_Manager SHALL return the Effective_Access containing the distinct active role_keys and the distinct active site_codes for that Principal
2. THE Access_Federation_Manager SHALL compute Effective_Access only from Access_Grants with status active whose site_code (when present) is an Active_Site_Code
3. WHEN a branch-scoped grant references a site_code that is no longer an Active_Site_Code, THE Access_Federation_Manager SHALL exclude that entire Access_Grant from the computed Effective_Access
4. THE Access_Federation_Manager SHALL resolve the requesting Principal from JWT context using `public.resolve_actor()` rather than from a client-supplied principal identifier
5. WHILE a Principal has a Governance_Role grant, THE Access_Federation_Manager SHALL return Effective_Access indicating governance scope without enumerating individual site_codes as a precondition for cross-site read access
6. THE Access_Federation_Manager SHALL return Effective_Access for read within 1 second for a Principal holding up to 50 active grants

### Requirement 6: Access Review and Recertification

**User Story:** As a compliance officer, I want periodic access reviews where each user's role and site grants are re-certified, so that stale or excessive access is detected and removed.

#### Acceptance Criteria

1. WHEN a Security_Admin_Role user initiates an Access_Review, THE Access_Federation_Manager SHALL create a review record with a generated UUID, review_period_start, review_period_due (a date later than review_period_start), status set to open, and a snapshot of every active Access_Grant in scope
2. WHEN a reviewer submits an Access_Review_Decision for a grant in an open Access_Review, THE Access_Federation_Manager SHALL record the decision (certified or revoked), the reviewer identity via `public.resolve_actor()`, and the decided_at timestamp
3. WHEN an Access_Review_Decision of revoked is recorded, THE Access_Federation_Manager SHALL set the referenced Access_Grant status to revoked and recompute the Principal's App_Metadata_Projection
4. WHILE an Access_Review has status open and at least one in-scope grant has no Access_Review_Decision, THE Access_Federation_Manager SHALL prevent the review from transitioning to status completed and SHALL return an error indicating undecided grants remain
5. IF the current date is later than review_period_due AND the Access_Review status is open, THEN THE Access_Federation_Manager SHALL mark the Access_Review as overdue and report the count of undecided grants
6. WHEN an Access_Review transitions to completed, THE Access_Federation_Manager SHALL record a Federation_Audit_Log entry containing the review identifier, counts of certified and revoked grants, and the completing reviewer

### Requirement 7: Separation of Duties on Grant Approval

**User Story:** As a security governance lead, I want grant approval to require a second person, so that no single individual can both request and approve their own access changes.

#### Acceptance Criteria

1. WHEN a Security_Admin_Role user submits a Grant_Request, THE Access_Federation_Manager SHALL create the request with status pending, requested_by via `public.resolve_actor()`, and requested_at timestamp without activating any Access_Grant
2. IF the approver identity for a Grant_Request equals the requested_by identity, THEN THE Access_Federation_Manager SHALL reject the approval and return an error indicating the requester cannot approve the same request (Separation_Of_Duties)
3. WHEN a Security_Admin_Role user other than the requester approves a pending Grant_Request, THE Access_Federation_Manager SHALL create the corresponding active Access_Grant, set the request status to approved, and recompute the Principal's App_Metadata_Projection
4. WHEN a Security_Admin_Role user rejects a pending Grant_Request, THE Access_Federation_Manager SHALL set the request status to rejected and SHALL NOT create any Access_Grant
5. WHERE a Grant_Request targets a Governance_Role or Security_Admin_Role, THE Access_Federation_Manager SHALL require approval from a user holding the admin role before activating the Access_Grant
6. THE Access_Federation_Manager SHALL record a Federation_Audit_Log entry for every Grant_Request submission, approval, and rejection with the requester and approver identities

### Requirement 8: Deactivation Cascades

**User Story:** As a security admin, I want grants automatically cleaned up when sites or users are deactivated, so that no access persists for inactive sites or departed users.

#### Acceptance Criteria

1. WHEN a Principal's `auth.users` record is deactivated or deleted, THE Access_Federation_Manager SHALL set all Access_Grants for that Principal to status revoked and recompute the App_Metadata_Projection to empty roles and empty site_codes
2. WHEN a site_code becomes absent from `public.get_active_site_codes()`, THE Access_Federation_Manager SHALL flag every active branch-scoped Access_Grant referencing that site_code for revocation review
3. WHERE a site deactivation cascade is configured to auto-revoke, THE Access_Federation_Manager SHALL set to status revoked only those Access_Grants already flagged for revocation review, and SHALL recompute affected Principals' App_Metadata_Projections
4. WHEN any deactivation cascade revokes one or more Access_Grants, THE Access_Federation_Manager SHALL record a Federation_Audit_Log entry per revoked grant identifying the cascade trigger (user_deactivation or site_deactivation)
5. IF revoking an Access_Grant would occur while the system currently holds exactly one active admin grant (the minimum threshold) and that grant is the one being revoked, THEN THE Access_Federation_Manager SHALL prevent the revocation and return an error indicating at least one active admin grant must remain

### Requirement 9: Federation Audit Trail

**User Story:** As a compliance or finance user, I want an immutable record of every access change, so that I can trace who granted or revoked what access to whom and when.

#### Acceptance Criteria

1. WHEN any Access_Grant is created, revoked, or reactivated, OR any Capability_Matrix entry changes, OR any Access_Review_Decision is recorded, THE Access_Federation_Manager SHALL record a Federation_Audit_Log entry containing event_type, principal_id, role_key, site_code, performed_by (via `public.resolve_actor()`), and performed_at (UTC timestamp)
2. THE Access_Federation_Manager SHALL store Federation_Audit_Log entries in an append-only table that rejects UPDATE and DELETE operations
3. WHEN a Security_Admin_Role or Governance_Role user queries the Federation_Audit_Log, THE Access_Federation_Manager SHALL support filtering by event_type, principal_id, role_key, site_code, performed_by, and a performed_at date range
4. THE Access_Federation_Manager SHALL retain Federation_Audit_Log entries for a minimum of 3 years
5. WHEN a grant or role-change event is recorded, THE Access_Federation_Manager SHALL include a JSON representation of the before and after state of the affected Access_Grant or Capability_Matrix entry

### Requirement 10: Grant Listing and Search

**User Story:** As a security admin, I want to search and filter grants and review their status efficiently, so that I can audit who has access to what across a growing organization.

#### Acceptance Criteria

1. WHEN a Security_Admin_Role user queries the grant list, THE Access_Federation_Manager SHALL support filtering by principal_id, role_key, role_category, site_code, and status (active or revoked)
2. WHEN a Security_Admin_Role user searches grants by Principal, THE Access_Federation_Manager SHALL support case-insensitive partial match on the Principal's email derived from `auth.users`
3. THE Access_Federation_Manager SHALL return all grant list queries with offset-based pagination using page and page_size parameters, defaulting page_size to 20 with a maximum of 100, and SHALL include total_count in the response
4. WHEN a Security_Admin_Role user requests the access summary for a single Principal, THE Access_Federation_Manager SHALL return all available components among active grants, the resulting App_Metadata_Projection, and the most recent Access_Review_Decision per grant, returning a partial response with the available components WHERE one or more components cannot be retrieved
5. THE Access_Federation_Manager SHALL return grant list query results within 2 seconds for datasets up to 10000 active grants

### Requirement 11: Access Control on C12 Itself

**User Story:** As an IT admin, I want C12 management protected so that only authorized roles can change access, while users can view their own grants, so that the access-federation layer cannot be abused to escalate privileges.

#### Acceptance Criteria

1. WHILE a user holds the admin or security_admin role in `app_metadata.roles`, THE Access_Federation_Manager SHALL allow creating, approving, revoking, and reviewing Access_Grants and editing the Capability_Matrix
2. IF a user without the admin or security_admin role attempts to create, approve, revoke, or review an Access_Grant or edit the Capability_Matrix, THEN THE Access_Federation_Manager SHALL reject the operation and return a permission denied error
3. WHILE any authenticated user is the subject of a grant, THE Access_Federation_Manager SHALL allow that Principal read-only access to their own Access_Grants and their own Effective_Access
4. WHILE a user holds a Governance_Role that is neither admin nor security_admin (operations, finance, or executive_owner), THE Access_Federation_Manager SHALL allow read-only access to all grants and the Federation_Audit_Log without write access to grants or the Capability_Matrix, and SHALL NOT reduce the write capability that criterion 11.1 grants to admin or security_admin
5. THE Access_Federation_Manager SHALL enforce access control through Supabase RLS policies gated `TO authenticated` that reuse the existing helper functions `public.has_any_app_role()`, `public.has_site_access()`, and `public.is_governance_role()`, without bypassing security via service_role from the client
6. THE Access_Federation_Manager SHALL perform privileged grant mutations through SECURITY DEFINER functions that re-check the caller's role inside the function and resolve the actor via `public.resolve_actor()` rather than trusting client-supplied actor identifiers
