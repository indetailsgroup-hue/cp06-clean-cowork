import React, { useEffect, useState } from 'react';
import { AppShell } from '../../../app/layouts/AppShell';
import { ArtifactList } from '../../../components/artifact/ArtifactList';
import { SavedViewFilterBar } from '../../../components/shell/SavedViewFilterBar';
import { supabase } from '../../../lib/supabaseClient';
import { ArtifactRecord } from '../../../types/artifact';

export const IngredientListScreen: React.FC = () => {
  const [ingredients, setIngredients] = useState<ArtifactRecord[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [newIngredient, setNewIngredient] = useState({ id: '', name: '' });
  const [isSubmitting, setIsSubmitting] = useState(false);

  const fetchIngredients = async () => {
    setIsLoading(true);
    try {
      const { data, error } = await supabase
        .from('tcck_artifacts')
        .select('*')
        .eq('module_type', 'ingredients')
        .order('created_at', { ascending: false });

      if (error) throw error;

      const mappedData: ArtifactRecord[] = data.map((item: any) => ({
        id: item.human_id,
        module: 'A2',
        displayName: item.display_name,
        state: item.state,
        ownerId: item.owner_id,
        riskLevel: item.risk_level,
        verificationLabel: item.verification_label,
        evidenceCount: 0,
        gateStatus: 'none',
        updatedAt: item.updated_at,
        boundaryCaveats: item.boundary_caveat ? [{ code: 'NOT_RUNTIME_VERIFIED', label: item.boundary_caveat }] : []
      }));

      setIngredients(mappedData);
    } catch (err) {
      console.error('Error fetching ingredients:', err);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchIngredients();
  }, []);

  const handleCreateIngredient = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newIngredient.id || !newIngredient.name) return;
    
    setIsSubmitting(true);
    try {
      const { error } = await supabase.from('tcck_artifacts').insert({
        human_id: newIngredient.id,
        display_name: newIngredient.name,
        module_type: 'ingredients',
        state: 'DRAFT',
        owner_id: 'L4-Procurement',
        risk_level: 'low',
        verification_label: 'operator-stated'
      });
      
      if (error) throw error;
      
      setIsModalOpen(false);
      setNewIngredient({ id: '', name: '' });
      await fetchIngredients(); // Refresh list
    } catch (err) {
      console.error('Error creating ingredient:', err);
      alert('Failed to create ingredient. See console.');
    } finally {
      setIsSubmitting(false);
    }
  };



  return (
    <AppShell currentUserLevel="L4">
      <div className="mb-6 flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-neutral-100">TCCK Module</h1>
          <p className="text-sm text-neutral-400 mt-1">Central Cloud Kitchen Management (Master Data & Execution).</p>
        </div>
        <button 
          onClick={() => setIsModalOpen(true)}
          className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-medium rounded-md transition-colors"
        >
          + New Ingredient
        </button>
      </div>

      {/* TCCK Sub-navigation */}
      <div className="flex items-center gap-6 border-b border-neutral-800 mb-6 pb-2">
        <button onClick={() => window.location.assign('/ingredients')} className="text-sm font-bold text-indigo-400 border-b-2 border-indigo-400 pb-2 -mb-[9px]">Ingredients</button>
        <button onClick={() => window.location.assign('/recipes')} className="text-sm font-medium text-neutral-400 hover:text-neutral-200 pb-2 -mb-[9px]">Recipes & BOM</button>
        <button onClick={() => window.location.assign('/inventory')} className="text-sm font-medium text-neutral-400 hover:text-neutral-200 pb-2 -mb-[9px]">Inventory Stock</button>
        <button onClick={() => window.location.assign('/master-sauce')} className="text-sm font-medium text-neutral-400 hover:text-neutral-200 pb-2 -mb-[9px]">Master Sauce</button>
        <button onClick={() => window.location.assign('/purchase')} className="text-sm font-medium text-neutral-400 hover:text-neutral-200 pb-2 -mb-[9px]">Purchase Orders</button>
      </div>

      <SavedViewFilterBar />
      
      {isLoading ? (
        <div className="p-8 text-center text-neutral-500 bg-[#0a0a0c] border border-neutral-800 rounded-lg">
          Loading ingredients from Supabase...
        </div>
      ) : (
        <ArtifactList 
          artifacts={ingredients} 
          onSelect={(id) => console.log('Navigate to', id)} 
        />
      )}

      {/* Create Modal */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm">
          <div className="bg-[#121214] border border-neutral-800 rounded-xl p-6 w-full max-w-md shadow-2xl">
            <h2 className="text-xl font-bold text-white mb-4">Create New Ingredient</h2>
            <form onSubmit={handleCreateIngredient}>
              <div className="space-y-4">
                <div>
                  <label className="block text-sm font-medium text-neutral-400 mb-1">Human ID (e.g. ING-M02)</label>
                  <input 
                    type="text" 
                    required
                    value={newIngredient.id}
                    onChange={(e) => setNewIngredient({...newIngredient, id: e.target.value})}
                    className="w-full bg-[#0a0a0c] border border-neutral-700 rounded-md px-3 py-2 text-white focus:outline-none focus:border-indigo-500"
                    placeholder="ING-XXX"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-neutral-400 mb-1">Ingredient Name</label>
                  <input 
                    type="text" 
                    required
                    value={newIngredient.name}
                    onChange={(e) => setNewIngredient({...newIngredient, name: e.target.value})}
                    className="w-full bg-[#0a0a0c] border border-neutral-700 rounded-md px-3 py-2 text-white focus:outline-none focus:border-indigo-500"
                    placeholder="e.g. พริกไทยดำป่น"
                  />
                </div>
              </div>
              <div className="mt-6 flex justify-end gap-3">
                <button 
                  type="button" 
                  onClick={() => setIsModalOpen(false)}
                  className="px-4 py-2 text-neutral-400 hover:text-white transition-colors text-sm"
                >
                  Cancel
                </button>
                <button 
                  type="submit" 
                  disabled={isSubmitting}
                  className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white rounded-md transition-colors text-sm font-medium"
                >
                  {isSubmitting ? 'Saving...' : 'Save Draft'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </AppShell>
  );
};
