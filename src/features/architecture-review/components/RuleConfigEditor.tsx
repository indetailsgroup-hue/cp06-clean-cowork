// src/features/architecture-review/components/RuleConfigEditor.tsx
// Editor component for managing consistency validation rules.
// Allows viewing built-in rules and displays validation errors for malformed rules.
// Validates: Requirements 9.1, 9.2, 9.6

import { useState, useCallback, useMemo } from 'react';
import type { ConsistencyRule, RuleSeverity, ArchitectureLayerId } from '../types';
import { ConsistencyRuleSchema } from '../consistencyRules';
import { BUILT_IN_CONSISTENCY_RULES } from '../consistencyRules';

// ===== Constants =====

const LAYER_OPTIONS: { value: ArchitectureLayerId; label: string }[] = [
  { value: 'governance_authoring', label: 'Governance Authoring' },
  { value: 'knowledge_package', label: 'Knowledge Package' },
  { value: 'review_approval', label: 'Review Approval' },
  { value: 'release_projection', label: 'Release Projection' },
  { value: 'runtime_operator', label: 'Runtime Operator' },
  { value: 'quality_evidence', label: 'Quality Evidence' },
  { value: 'franchise_execution', label: 'Franchise Execution' },
  { value: 'agent_orchestration', label: 'Agent Orchestration' },
  { value: 'external_brain', label: 'External Brain' },
  { value: 'master_data', label: 'Master Data' },
];

const SEVERITY_OPTIONS: { value: RuleSeverity; label: string }[] = [
  { value: 'error', label: 'Error' },
  { value: 'warning', label: 'Warning' },
  { value: 'info', label: 'Info' },
];

// ===== Types =====

interface RuleValidationError {
  field: string;
  message: string;
}

interface NewRuleFormData {
  id: string;
  sourceLayer: ArchitectureLayerId;
  targetLayer: ArchitectureLayerId;
  comparisonLogic: string;
  severity: RuleSeverity;
  description: string;
}

const EMPTY_FORM: NewRuleFormData = {
  id: '',
  sourceLayer: 'governance_authoring',
  targetLayer: 'knowledge_package',
  comparisonLogic: '',
  severity: 'warning',
  description: '',
};

// ===== Severity Badge Styles =====

const SEVERITY_BADGE: Record<RuleSeverity, string> = {
  error: 'bg-red-50 text-red-700 border-red-200',
  warning: 'bg-yellow-50 text-yellow-700 border-yellow-200',
  info: 'bg-blue-50 text-blue-700 border-blue-200',
};

// ===== Helper: Format layer ID =====

function formatLayerId(layerId: string): string {
  return layerId
    .split('_')
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ');
}

// ===== RuleConfigEditor =====

export interface RuleConfigEditorProps {
  /** Custom rules provided by the user (in addition to built-in rules) */
  customRules: ConsistencyRule[];
  /** Callback when rules change (add/remove custom rule) */
  onRulesChange: (rules: ConsistencyRule[]) => void;
  /** Rule loading error (e.g., from malformed rule file) */
  loadError: string | null;
  /** Field-level indicators for load errors */
  loadErrorFields?: RuleValidationError[];
}

/**
 * RuleConfigEditor — manages consistency validation rule configurations.
 * Shows built-in rules (read-only) and allows adding/removing custom rules.
 * Displays validation errors with specific field indicators when rules are malformed.
 */
export function RuleConfigEditor({
  customRules,
  onRulesChange,
  loadError,
  loadErrorFields,
}: RuleConfigEditorProps) {
  const [showAddForm, setShowAddForm] = useState(false);
  const [formData, setFormData] = useState<NewRuleFormData>(EMPTY_FORM);
  const [formErrors, setFormErrors] = useState<RuleValidationError[]>([]);

  const totalRuleCount = useMemo(
    () => BUILT_IN_CONSISTENCY_RULES.length + customRules.length,
    [customRules],
  );

  const handleFormChange = useCallback(
    (field: keyof NewRuleFormData, value: string) => {
      setFormData((prev) => ({ ...prev, [field]: value }));
      // Clear field error on change
      setFormErrors((prev) => prev.filter((e) => e.field !== field));
    },
    [],
  );

  const handleAddRule = useCallback(() => {
    // Validate with zod schema
    const parseResult = ConsistencyRuleSchema.safeParse(formData);

    if (!parseResult.success) {
      const errors: RuleValidationError[] = parseResult.error.issues.map((issue) => ({
        field: issue.path.join('.'),
        message: issue.message,
      }));
      setFormErrors(errors);
      return;
    }

    // Check max 200 rules
    if (totalRuleCount >= 200) {
      setFormErrors([
        { field: 'id', message: 'Maximum of 200 rules reached. Remove a custom rule first.' },
      ]);
      return;
    }

    // Check duplicate ID
    const allRuleIds = [
      ...BUILT_IN_CONSISTENCY_RULES.map((r) => r.id),
      ...customRules.map((r) => r.id),
    ];
    if (allRuleIds.includes(formData.id)) {
      setFormErrors([{ field: 'id', message: 'Rule ID already exists.' }]);
      return;
    }

    onRulesChange([...customRules, formData as ConsistencyRule]);
    setFormData(EMPTY_FORM);
    setFormErrors([]);
    setShowAddForm(false);
  }, [formData, customRules, onRulesChange, totalRuleCount]);

  const handleRemoveCustomRule = useCallback(
    (ruleId: string) => {
      onRulesChange(customRules.filter((r) => r.id !== ruleId));
    },
    [customRules, onRulesChange],
  );

  const handleCancelAdd = useCallback(() => {
    setShowAddForm(false);
    setFormData(EMPTY_FORM);
    setFormErrors([]);
  }, []);

  const getFieldError = useCallback(
    (field: string): string | undefined => {
      return formErrors.find((e) => e.field === field)?.message;
    },
    [formErrors],
  );

  return (
    <div className="space-y-4">
      {/* Rule loading error */}
      {loadError && (
        <div
          className="p-3 rounded-md bg-red-50 border border-red-200"
          role="alert"
          aria-live="polite"
        >
          <p className="text-xs font-medium text-red-800 mb-1">Rule Loading Error</p>
          <p className="text-xs text-red-700">{loadError}</p>
          {loadErrorFields && loadErrorFields.length > 0 && (
            <ul className="mt-2 space-y-1">
              {loadErrorFields.map((err, index) => (
                <li
                  key={`${err.field}-${index}`}
                  className="text-xs text-red-600 flex items-start gap-1"
                >
                  <span className="font-mono font-medium shrink-0 bg-red-100 px-1 rounded">
                    {err.field}
                  </span>
                  <span>{err.message}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {/* Rule count info */}
      <div className="flex items-center justify-between">
        <p className="text-xs text-gray-500">
          <strong className="text-gray-700">{totalRuleCount}</strong> / 200 rules configured
          ({BUILT_IN_CONSISTENCY_RULES.length} built-in, {customRules.length} custom)
        </p>
        {!showAddForm && (
          <button
            onClick={() => setShowAddForm(true)}
            disabled={totalRuleCount >= 200}
            className={`px-3 py-1.5 text-xs font-medium rounded-md border transition-colors ${
              totalRuleCount >= 200
                ? 'bg-gray-100 text-gray-400 border-gray-200 cursor-not-allowed'
                : 'bg-gray-800 text-white border-gray-800 hover:bg-gray-700'
            }`}
            aria-label="Add custom rule"
          >
            Add Rule
          </button>
        )}
      </div>

      {/* Add rule form */}
      {showAddForm && (
        <div className="p-4 rounded-lg border border-gray-200 bg-gray-50 space-y-3">
          <h4 className="text-xs font-semibold text-gray-700 uppercase">New Custom Rule</h4>

          {/* ID */}
          <div>
            <label htmlFor="rule-id" className="block text-xs font-medium text-gray-600 mb-1">
              Rule ID
            </label>
            <input
              id="rule-id"
              type="text"
              value={formData.id}
              onChange={(e) => handleFormChange('id', e.target.value)}
              placeholder="my-custom-rule"
              className={`w-full px-3 py-1.5 text-sm border rounded-md focus:outline-none focus:ring-2 focus:ring-gray-400 ${
                getFieldError('id') ? 'border-red-300 bg-red-50' : 'border-gray-300'
              }`}
              aria-invalid={!!getFieldError('id')}
              aria-describedby={getFieldError('id') ? 'rule-id-error' : undefined}
            />
            {getFieldError('id') && (
              <p id="rule-id-error" className="text-xs text-red-600 mt-0.5">
                {getFieldError('id')}
              </p>
            )}
          </div>

          {/* Source + Target Layer */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="rule-source" className="block text-xs font-medium text-gray-600 mb-1">
                Source Layer
              </label>
              <select
                id="rule-source"
                value={formData.sourceLayer}
                onChange={(e) => handleFormChange('sourceLayer', e.target.value)}
                className={`w-full px-3 py-1.5 text-sm border rounded-md focus:outline-none focus:ring-2 focus:ring-gray-400 ${
                  getFieldError('sourceLayer') ? 'border-red-300 bg-red-50' : 'border-gray-300'
                }`}
                aria-invalid={!!getFieldError('sourceLayer')}
              >
                {LAYER_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
              {getFieldError('sourceLayer') && (
                <p className="text-xs text-red-600 mt-0.5">{getFieldError('sourceLayer')}</p>
              )}
            </div>
            <div>
              <label htmlFor="rule-target" className="block text-xs font-medium text-gray-600 mb-1">
                Target Layer
              </label>
              <select
                id="rule-target"
                value={formData.targetLayer}
                onChange={(e) => handleFormChange('targetLayer', e.target.value)}
                className={`w-full px-3 py-1.5 text-sm border rounded-md focus:outline-none focus:ring-2 focus:ring-gray-400 ${
                  getFieldError('targetLayer') ? 'border-red-300 bg-red-50' : 'border-gray-300'
                }`}
                aria-invalid={!!getFieldError('targetLayer')}
              >
                {LAYER_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
              {getFieldError('targetLayer') && (
                <p className="text-xs text-red-600 mt-0.5">{getFieldError('targetLayer')}</p>
              )}
            </div>
          </div>

          {/* Comparison Logic */}
          <div>
            <label
              htmlFor="rule-comparison"
              className="block text-xs font-medium text-gray-600 mb-1"
            >
              Comparison Logic (function reference)
            </label>
            <input
              id="rule-comparison"
              type="text"
              value={formData.comparisonLogic}
              onChange={(e) => handleFormChange('comparisonLogic', e.target.value)}
              placeholder="compareMyEntities"
              className={`w-full px-3 py-1.5 text-sm border rounded-md focus:outline-none focus:ring-2 focus:ring-gray-400 ${
                getFieldError('comparisonLogic') ? 'border-red-300 bg-red-50' : 'border-gray-300'
              }`}
              aria-invalid={!!getFieldError('comparisonLogic')}
              aria-describedby={
                getFieldError('comparisonLogic') ? 'rule-comparison-error' : undefined
              }
            />
            {getFieldError('comparisonLogic') && (
              <p id="rule-comparison-error" className="text-xs text-red-600 mt-0.5">
                {getFieldError('comparisonLogic')}
              </p>
            )}
          </div>

          {/* Severity */}
          <div>
            <label htmlFor="rule-severity" className="block text-xs font-medium text-gray-600 mb-1">
              Severity
            </label>
            <select
              id="rule-severity"
              value={formData.severity}
              onChange={(e) => handleFormChange('severity', e.target.value)}
              className={`w-full px-3 py-1.5 text-sm border rounded-md focus:outline-none focus:ring-2 focus:ring-gray-400 ${
                getFieldError('severity') ? 'border-red-300 bg-red-50' : 'border-gray-300'
              }`}
              aria-invalid={!!getFieldError('severity')}
            >
              {SEVERITY_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
            {getFieldError('severity') && (
              <p className="text-xs text-red-600 mt-0.5">{getFieldError('severity')}</p>
            )}
          </div>

          {/* Description */}
          <div>
            <label
              htmlFor="rule-description"
              className="block text-xs font-medium text-gray-600 mb-1"
            >
              Description (max 500 chars)
            </label>
            <textarea
              id="rule-description"
              value={formData.description}
              onChange={(e) => handleFormChange('description', e.target.value)}
              placeholder="Describe what this rule validates…"
              rows={2}
              maxLength={500}
              className={`w-full px-3 py-1.5 text-sm border rounded-md focus:outline-none focus:ring-2 focus:ring-gray-400 resize-none ${
                getFieldError('description') ? 'border-red-300 bg-red-50' : 'border-gray-300'
              }`}
              aria-invalid={!!getFieldError('description')}
              aria-describedby={getFieldError('description') ? 'rule-desc-error' : undefined}
            />
            {getFieldError('description') && (
              <p id="rule-desc-error" className="text-xs text-red-600 mt-0.5">
                {getFieldError('description')}
              </p>
            )}
            <p className="text-xs text-gray-400 mt-0.5 text-right">
              {formData.description.length}/500
            </p>
          </div>

          {/* Form buttons */}
          <div className="flex justify-end gap-2 pt-1">
            <button
              onClick={handleCancelAdd}
              className="px-3 py-1.5 text-xs font-medium text-gray-600 border border-gray-300 rounded-md hover:bg-gray-100 transition-colors"
            >
              Cancel
            </button>
            <button
              onClick={handleAddRule}
              className="px-3 py-1.5 text-xs font-medium bg-gray-800 text-white border border-gray-800 rounded-md hover:bg-gray-700 transition-colors"
            >
              Add Rule
            </button>
          </div>
        </div>
      )}

      {/* Built-in rules list */}
      <div>
        <h4 className="text-xs font-semibold text-gray-500 uppercase mb-2">Built-in Rules</h4>
        <ul className="space-y-2" role="list" aria-label="Built-in consistency rules">
          {BUILT_IN_CONSISTENCY_RULES.map((rule) => (
            <li
              key={rule.id}
              className="px-3 py-2 rounded-md border border-gray-100 bg-white"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-medium text-gray-800 truncate">
                  {rule.id}
                </span>
                <div className="flex items-center gap-2 shrink-0">
                  <span
                    className={`px-2 py-0.5 text-xs font-medium rounded border ${SEVERITY_BADGE[rule.severity]}`}
                  >
                    {rule.severity}
                  </span>
                  <span className="px-2 py-0.5 text-xs font-medium rounded border bg-gray-50 text-gray-500 border-gray-200">
                    built-in
                  </span>
                </div>
              </div>
              <p className="text-xs text-gray-500 mt-1">
                {formatLayerId(rule.sourceLayer)} → {formatLayerId(rule.targetLayer)}
              </p>
              <p className="text-xs text-gray-500 mt-0.5 line-clamp-2">
                {rule.description}
              </p>
            </li>
          ))}
        </ul>
      </div>

      {/* Custom rules list */}
      {customRules.length > 0 && (
        <div>
          <h4 className="text-xs font-semibold text-gray-500 uppercase mb-2">Custom Rules</h4>
          <ul className="space-y-2" role="list" aria-label="Custom consistency rules">
            {customRules.map((rule) => (
              <li
                key={rule.id}
                className="px-3 py-2 rounded-md border border-gray-100 bg-white"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-medium text-gray-800 truncate">
                    {rule.id}
                  </span>
                  <div className="flex items-center gap-2 shrink-0">
                    <span
                      className={`px-2 py-0.5 text-xs font-medium rounded border ${SEVERITY_BADGE[rule.severity]}`}
                    >
                      {rule.severity}
                    </span>
                    <button
                      onClick={() => handleRemoveCustomRule(rule.id)}
                      className="px-2 py-0.5 text-xs font-medium rounded border border-red-200 text-red-600 hover:bg-red-50 transition-colors"
                      aria-label={`Remove rule ${rule.id}`}
                    >
                      Remove
                    </button>
                  </div>
                </div>
                <p className="text-xs text-gray-500 mt-1">
                  {formatLayerId(rule.sourceLayer)} → {formatLayerId(rule.targetLayer)}
                </p>
                <p className="text-xs text-gray-500 mt-0.5 line-clamp-2">
                  {rule.description}
                </p>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

export default RuleConfigEditor;
