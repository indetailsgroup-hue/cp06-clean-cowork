import React from 'react';
import { AppShell } from '../../../app/layouts/AppShell';
import { ArtifactDetailLayout } from '../../../components/artifact/ArtifactDetailLayout';
import { BoundaryGuard } from '../../../components/primitives/BoundaryGuard';
import { mockProjects } from '../../../lib/mock-data/monolith';

export const DesignSpecScreen: React.FC = () => {
  const project = mockProjects[0];
  
  return (
    <AppShell currentUserLevel="L4">
      <ArtifactDetailLayout 
        artifact={project}
        onBack={() => console.log('Go back')}
      >
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
          <div className="lg:col-span-2 space-y-8">
            <BoundaryGuard caveats={[{ code: 'NOT_RUNTIME_VERIFIED', label: 'FROZEN state means no edits allowed. Awaiting Manufacturing Release Gate.' }]}>
              <div className="p-4 rounded-lg bg-[#0D0D0F] border border-neutral-800 text-sm text-neutral-300">
                <h3 className="text-lg font-semibold text-neutral-200 mb-4">Geometry Contract</h3>
                <ul className="space-y-2 text-neutral-400 font-mono text-xs">
                  <li>X_DIM: 1200mm</li>
                  <li>Y_DIM: 600mm</li>
                  <li>Z_DIM: 900mm</li>
                  <li>MATERIAL: PLY-18-BIRCH</li>
                </ul>
              </div>
            </BoundaryGuard>
          </div>
        </div>
      </ArtifactDetailLayout>
    </AppShell>
  );
};
