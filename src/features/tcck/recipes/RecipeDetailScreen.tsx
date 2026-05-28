import React, { useEffect, useState } from 'react';
import { AppShell } from '../../../app/layouts/AppShell';
import { ArtifactDetailLayout } from '../../../components/artifact/ArtifactDetailLayout';
import { EvidencePanel } from '../../../components/evidence/EvidencePanel';
import { GatePanel } from '../../../components/gate/GatePanel';
import { AIAssistCard } from '../../../components/ai/AIAssistCard';
import { RiskSignalCard } from '../../../components/shell/RiskSignalCard';
import { RuntimeCaveatBadge } from '../../../components/primitives/RuntimeCaveatBadge';
import { supabase } from '../../../lib/supabaseClient';
import { ArtifactRecord } from '../../../types/artifact';

export const RecipeDetailScreen: React.FC = () => {
  const [artifact, setArtifact] = useState<ArtifactRecord | null>(null);
  const [evidence, setEvidence] = useState<any[]>([]);
  const [gate, setGate] = useState<any | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    const fetchData = async () => {
      try {
        // Fetch first recipe
        const { data: artifactsData, error: artifactError } = await supabase
          .from('tcck_artifacts')
          .select('*')
          .eq('module_type', 'recipes')
          .limit(1);

        if (artifactError) throw artifactError;

        if (artifactsData && artifactsData.length > 0) {
          const dbArtifact = artifactsData[0];
          const mappedArtifact: ArtifactRecord = {
            id: dbArtifact.human_id,
            module: 'A3',
            displayName: dbArtifact.display_name,
            state: dbArtifact.state,
            ownerId: dbArtifact.owner_id,
            riskLevel: dbArtifact.risk_level,
            verificationLabel: dbArtifact.verification_label,
            evidenceCount: 0,
            gateStatus: 'none',
            updatedAt: dbArtifact.updated_at,
            boundaryCaveats: dbArtifact.boundary_caveat ? [{ code: 'NOT_RUNTIME_VERIFIED', label: dbArtifact.boundary_caveat }] : []
          };
          setArtifact(mappedArtifact);

          // Fetch evidence
          const { data: evidenceData } = await supabase
            .from('tcck_evidence')
            .select('*')
            .eq('artifact_id', dbArtifact.id);
          
          if (evidenceData) {
            setEvidence(evidenceData.map(e => ({
              id: e.human_id,
              evidenceType: e.evidence_type,
              sourceType: e.source_type,
              verificationLabel: e.verification_label,
              uploadedBy: e.uploaded_by,
              reviewStatus: e.review_status,
              caveat: e.caveat
            })));
          }

          // Fetch gate
          const { data: gateData } = await supabase
            .from('tcck_gates')
            .select('*')
            .eq('artifact_id', dbArtifact.id)
            .limit(1);

          if (gateData && gateData.length > 0) {
            const g = gateData[0];
            setGate({
              id: g.human_id,
              artifactId: mappedArtifact.id,
              gateType: g.gate_type,
              currentState: g.current_state,
              requestedState: g.requested_state,
              missingEvidence: g.missing_evidence || [],
              riskLabels: g.risk_labels || [],
              boundaryStatements: g.boundary_statements || []
            });
          }
        }
      } catch (err) {
        console.error('Error fetching recipe detail:', err);
      } finally {
        setIsLoading(false);
      }
    };

    fetchData();
  }, []);

  return (
    <AppShell currentUserLevel="L4">
      {isLoading ? (
        <div className="p-8 text-center text-neutral-500 bg-[#0a0a0c] border border-neutral-800 rounded-lg">
          Loading Recipe from Supabase...
        </div>
      ) : !artifact ? (
        <div className="p-8 text-center text-neutral-500 bg-[#0a0a0c] border border-neutral-800 rounded-lg">
          No Recipe found in Database. Please insert data first.
        </div>
      ) : (
        <ArtifactDetailLayout 
          artifact={artifact}
          onBack={() => console.log('Go back')}
        >
          <div className="flex justify-between items-center mb-6">
            <div>
              <h1 className="text-2xl font-bold text-neutral-100">TCCK Module</h1>
              <p className="text-sm text-neutral-400 mt-1">Central Cloud Kitchen Management (Master Data & Execution).</p>
            </div>
            <div className="flex gap-2">
              <button className="px-4 py-2 bg-neutral-800 hover:bg-neutral-700 text-white text-sm font-medium rounded-md transition-colors border border-neutral-700">
                Edit BOM
              </button>
              <button 
                onClick={async () => {
                  if (confirm('Are you sure you want to run a test production run of 5 portions? This will backflush inventory.')) {
                    const { data, error } = await supabase.rpc('tcck_backflush_production', {
                      p_recipe_id: artifact.id,
                      p_produced_qty: 5
                    });
                    if (error) {
                      alert('Error: ' + error.message);
                    } else if (data && !data.success) {
                      alert('Backflush Failed: ' + data.message);
                    } else {
                      alert('Success: ' + (data?.message || 'Inventory Deducted successfully.'));
                      // Real app would refetch inventory or redirect to inventory screen
                    }
                  }
                }}
                className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-medium rounded-md transition-colors">
                Produce (Backflush)
              </button>
            </div>
          </div>

          {/* TCCK Sub-navigation */}
          <div className="flex items-center gap-6 border-b border-neutral-800 mb-6 pb-2">
            <button onClick={() => window.location.assign('/ingredients')} className="text-sm font-medium text-neutral-400 hover:text-neutral-200 pb-2 -mb-[9px]">Ingredients</button>
            <button onClick={() => window.location.assign('/recipes')} className="text-sm font-bold text-indigo-400 border-b-2 border-indigo-400 pb-2 -mb-[9px]">Recipes & BOM</button>
            <button onClick={() => window.location.assign('/inventory')} className="text-sm font-medium text-neutral-400 hover:text-neutral-200 pb-2 -mb-[9px]">Inventory Stock</button>
            <button onClick={() => window.location.assign('/master-sauce')} className="text-sm font-medium text-neutral-400 hover:text-neutral-200 pb-2 -mb-[9px]">Master Sauce</button>
            <button onClick={() => window.location.assign('/purchase')} className="text-sm font-medium text-neutral-400 hover:text-neutral-200 pb-2 -mb-[9px]">Purchase Orders</button>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
            <div className="lg:col-span-2 space-y-8">
              <section>
                <div className="flex items-center gap-3 mb-4">
                  <h2 className="text-lg font-semibold text-neutral-200">Recipe Specification</h2>
                  <RuntimeCaveatBadge />
                </div>
                <div className="p-4 rounded-lg bg-[#0D0D0F] border border-neutral-800 text-sm text-neutral-300">
                  <p><strong>Yield:</strong> 12 portions</p>
                  <p className="mt-2"><strong>Instructions:</strong></p>
                  <ol className="list-decimal pl-5 mt-2 space-y-1 text-neutral-400">
                    <li>Prepare tart base.</li>
                    <li>Mix banana and cream cheese.</li>
                    <li>Bake at 180C for 25 mins.</li>
                  </ol>
                </div>
              </section>

              <section>
                <EvidencePanel records={evidence} userLevel="L4" />
              </section>

              {gate && (
                <section>
                  <h2 className="text-lg font-semibold text-neutral-200 mb-4">Governance Gate</h2>
                  <GatePanel gate={gate} userLevel="L4" />
                </section>
              )}
            </div>

            <div className="space-y-6">
              <RiskSignalCard 
                riskLevel={artifact.riskLevel as 'low' | 'medium' | 'high' | 'critical'} 
                signals={gate ? gate.missingEvidence.map((e: string) => `Missing ${e}`) : []} 
              />
              
              <AIAssistCard 
                suggestion="Consider substituting 'เอโร่ ทาร์ตไข่เหลว' for better cost-efficiency based on current inventory levels."
                context="Inventory analytics show a 15% surplus of liquid tart base expiring in 14 days."
              />
            </div>
          </div>
        </ArtifactDetailLayout>
      )}
    </AppShell>
  );
};
