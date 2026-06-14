// src/features/architecture-review/components/ConsistencyValidatorPanel.tsx
// Container component for the Consistency Validator panel.
// Orchestrates rule management, validation execution, and results display.
// Validates: Requirements 9.1, 9.2, 9.3, 9.4, 9.5, 9.6

import { useState, useCallback } from 'react';
import {
  useArchReviewDispatch,
  useArchReviewSelector,
} from './ArchitectureReviewStoreProvider';
import { runConsistencyValidation } from '../architectureReviewStore';
import { BUILT_IN_CONSISTENCY_RULES } from '../consistencyRules';
import { RuleConfigEditor } from './RuleConfigEditor';
import { ValidationResultsList } from './ValidationResultsList';
import type { ConsistencyRule } from '../types';

// ===== ConsistencyValidatorPanel =====

/**
 * ConsistencyValidatorPanel — main panel for consistency validation.
 * Reads results from Redux store, manages custom rules locally,
 * and provides a "Run Validation" button to trigger the validation thunk.
 */
export function ConsistencyValidatorPanel() {
  const dispatch = useArchReviewDispatch();

  // Store selectors
  const consistencyResults = useArchReviewSelector(
    (state) => state.architectureReview.consistencyResults,
  );
  const isLoading = useArchReviewSelector(
    (state) => state.architectureReview.loading['consistencyResults'] ?? false,
  );
  const error = useArchReviewSelector(
    (state) => state.architectureReview.errors['consistencyResults'] ?? null,
  );
  const lastRefreshed = useArchReviewSelector(
    (state) => state.architectureReview.lastRefreshedAt['consistencyResults'] ?? null,
  );

  // Local state for custom rules and tab navigation
  const [customRules, setCustomRules] = useState<ConsistencyRule[]>([]);
  const [activeTab, setActiveTab] = useState<'results' | 'rules'>('results');
  const [ruleLoadError, setRuleLoadError] = useState<string | null>(null);
  const [ruleLoadErrorFields, setRuleLoadErrorFields] = useState<
    { field: string; message: string }[]
  >([]);

  // Combine built-in + custom rules for validation runs
  const handleRunValidation = useCallback(() => {
    const allRules = [...BUILT_IN_CONSISTENCY_RULES, ...customRules];
    dispatch(runConsistencyValidation({ rules: allRules }));
  }, [dispatch, customRules]);

  // Custom rules management
  const handleRulesChange = useCallback((rules: ConsistencyRule[]) => {
    setCustomRules(rules);
    // Clear any previous load errors when rules change
    setRuleLoadError(null);
    setRuleLoadErrorFields([]);
  }, []);

  return (
    <section
      className="rounded-lg border border-gray-200 bg-white p-4 shadow-sm"
      role="region"
      aria-label="Consistency Validator"
    >
      {/* Header */}
      <div className="flex items-center justify-between mb-4">
        <div>
          <h3 className="text-sm font-semibold text-gray-800">Consistency Validator</h3>
          {lastRefreshed && (
            <p className="text-xs text-gray-400 mt-0.5">
              Last run: {new Date(lastRefreshed).toLocaleString()}
            </p>
          )}
        </div>
        <button
          onClick={handleRunValidation}
          disabled={isLoading}
          className={`px-3 py-1.5 text-xs font-medium rounded-md border transition-colors ${
            isLoading
              ? 'bg-gray-100 text-gray-400 border-gray-200 cursor-not-allowed'
              : 'bg-gray-800 text-white border-gray-800 hover:bg-gray-700'
          }`}
          aria-label="Run consistency validation"
        >
          {isLoading ? 'Running…' : 'Run Validation'}
        </button>
      </div>

      {/* Error state */}
      {error && (
        <div
          className="mb-4 p-3 rounded-md bg-red-50 border border-red-100"
          role="alert"
          aria-live="polite"
        >
          <p className="text-xs text-red-700">{error}</p>
        </div>
      )}

      {/* Tab navigation */}
      <div className="flex border-b border-gray-200 mb-4" role="tablist" aria-label="Validator tabs">
        <button
          role="tab"
          aria-selected={activeTab === 'results'}
          aria-controls="panel-results"
          onClick={() => setActiveTab('results')}
          className={`px-4 py-2 text-xs font-medium border-b-2 transition-colors ${
            activeTab === 'results'
              ? 'border-gray-800 text-gray-800'
              : 'border-transparent text-gray-500 hover:text-gray-700'
          }`}
        >
          Results
          {consistencyResults.length > 0 && (
            <span className="ml-1.5 px-1.5 py-0.5 text-xs rounded-full bg-gray-100 text-gray-600">
              {consistencyResults.length}
            </span>
          )}
        </button>
        <button
          role="tab"
          aria-selected={activeTab === 'rules'}
          aria-controls="panel-rules"
          onClick={() => setActiveTab('rules')}
          className={`px-4 py-2 text-xs font-medium border-b-2 transition-colors ${
            activeTab === 'rules'
              ? 'border-gray-800 text-gray-800'
              : 'border-transparent text-gray-500 hover:text-gray-700'
          }`}
        >
          Rules
          <span className="ml-1.5 px-1.5 py-0.5 text-xs rounded-full bg-gray-100 text-gray-600">
            {BUILT_IN_CONSISTENCY_RULES.length + customRules.length}
          </span>
        </button>
      </div>

      {/* Tab panels */}
      <div
        id="panel-results"
        role="tabpanel"
        aria-labelledby="Results"
        hidden={activeTab !== 'results'}
      >
        {activeTab === 'results' && (
          <>
            {/* Loading state */}
            {isLoading && consistencyResults.length === 0 && (
              <div className="flex items-center justify-center py-8">
                <p className="text-sm text-gray-400">
                  Executing consistency rules across layers…
                </p>
              </div>
            )}

            {/* Empty state — no results yet */}
            {!isLoading && consistencyResults.length === 0 && !error && (
              <div className="text-center py-8">
                <p className="text-sm text-gray-500">
                  No validation results available. Click "Run Validation" to check consistency.
                </p>
              </div>
            )}

            {/* Results */}
            {consistencyResults.length > 0 && (
              <ValidationResultsList results={consistencyResults} />
            )}
          </>
        )}
      </div>

      <div
        id="panel-rules"
        role="tabpanel"
        aria-labelledby="Rules"
        hidden={activeTab !== 'rules'}
      >
        {activeTab === 'rules' && (
          <RuleConfigEditor
            customRules={customRules}
            onRulesChange={handleRulesChange}
            loadError={ruleLoadError}
            loadErrorFields={ruleLoadErrorFields}
          />
        )}
      </div>
    </section>
  );
}

export default ConsistencyValidatorPanel;
