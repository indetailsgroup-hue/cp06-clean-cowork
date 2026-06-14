// src/features/enterprise-structure/components/LocationForm.tsx
// Form for creating a new Location with Zod validation and react-hook-form
// Requirements: 3.1, 3.4, 9.2

import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { locationSchema, type LocationFormInput } from '../schemas/locationSchema';
import { useCreateLocation } from '../hooks/useLocations';
import { useCompanies } from '../hooks/useCompanies';
import type { LocationType } from '../types/enterprise';

const LOCATION_TYPE_OPTIONS: { value: LocationType; label: string }[] = [
  { value: 'central_kitchen', label: 'Central Kitchen' },
  { value: 'branch_kitchen', label: 'Branch Kitchen' },
  { value: 'warehouse', label: 'Warehouse' },
  { value: 'hub', label: 'Hub' },
];

export interface LocationFormProps {
  /** Called after a location is successfully created */
  onSuccess?: (locationId: string) => void;
}

export function LocationForm({ onSuccess }: LocationFormProps) {
  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<LocationFormInput>({
    resolver: zodResolver(locationSchema),
    defaultValues: {
      location_name: '',
      site_code: '',
      location_type: undefined,
      company_id: '',
      address_line: '',
      district: '',
      province: '',
      postal_code: '',
    },
  });

  const createLocation = useCreateLocation();
  const { data: companiesData } = useCompanies({ is_active: true, page_size: 100 });
  const companies = companiesData?.data ?? [];

  const onSubmit = async (data: LocationFormInput) => {
    try {
      const locationId = await createLocation.mutateAsync({
        company_id: data.company_id,
        location_name: data.location_name,
        site_code: data.site_code,
        location_type: data.location_type,
        address_line: data.address_line ?? undefined,
        district: data.district ?? undefined,
        province: data.province ?? undefined,
        postal_code: data.postal_code ?? undefined,
      });
      reset();
      onSuccess?.(locationId);
    } catch {
      // Error is available via createLocation.error
    }
  };

  return (
    <form
      onSubmit={handleSubmit(onSubmit)}
      aria-label="Create location form"
      className="space-y-4 max-w-lg"
    >
      <h2 className="text-lg font-semibold">Create Location</h2>

      {/* Location Name */}
      <div>
        <label htmlFor="location_name" className="block text-sm font-medium text-gray-700">
          Location Name
        </label>
        <input
          id="location_name"
          type="text"
          {...register('location_name')}
          aria-invalid={!!errors.location_name}
          aria-describedby={errors.location_name ? 'location_name-error' : undefined}
          className="mt-1 block w-full rounded border border-gray-300 px-3 py-2 text-sm focus:border-blue-500 focus:ring-1 focus:ring-blue-500"
        />
        {errors.location_name && (
          <p id="location_name-error" className="mt-1 text-sm text-red-600" role="alert">
            {errors.location_name.message}
          </p>
        )}
      </div>

      {/* Site Code */}
      <div>
        <label htmlFor="site_code" className="block text-sm font-medium text-gray-700">
          Site Code
        </label>
        <input
          id="site_code"
          type="text"
          {...register('site_code')}
          aria-invalid={!!errors.site_code}
          aria-describedby="site_code-hint site_code-error"
          placeholder="BKK-SILOM-01"
          className="mt-1 block w-full rounded border border-gray-300 px-3 py-2 text-sm focus:border-blue-500 focus:ring-1 focus:ring-blue-500"
        />
        <p id="site_code-hint" className="mt-1 text-xs text-gray-500">
          Format: BKK-SILOM-01 (3-letter city, area name, 2-digit sequence)
        </p>
        {errors.site_code && (
          <p id="site_code-error" className="mt-1 text-sm text-red-600" role="alert">
            {errors.site_code.message}
          </p>
        )}
      </div>

      {/* Location Type */}
      <div>
        <label htmlFor="location_type" className="block text-sm font-medium text-gray-700">
          Location Type
        </label>
        <select
          id="location_type"
          {...register('location_type')}
          aria-invalid={!!errors.location_type}
          aria-describedby={errors.location_type ? 'location_type-error' : undefined}
          className="mt-1 block w-full rounded border border-gray-300 px-3 py-2 text-sm focus:border-blue-500 focus:ring-1 focus:ring-blue-500"
        >
          <option value="">Select location type</option>
          {LOCATION_TYPE_OPTIONS.map((opt) => (
            <option key={opt.value} value={opt.value}>
              {opt.label}
            </option>
          ))}
        </select>
        {errors.location_type && (
          <p id="location_type-error" className="mt-1 text-sm text-red-600" role="alert">
            {errors.location_type.message}
          </p>
        )}
      </div>

      {/* Company Selector */}
      <div>
        <label htmlFor="company_id" className="block text-sm font-medium text-gray-700">
          Company
        </label>
        <select
          id="company_id"
          {...register('company_id')}
          aria-invalid={!!errors.company_id}
          aria-describedby={errors.company_id ? 'company_id-error' : undefined}
          className="mt-1 block w-full rounded border border-gray-300 px-3 py-2 text-sm focus:border-blue-500 focus:ring-1 focus:ring-blue-500"
        >
          <option value="">Select company</option>
          {companies.map((c) => (
            <option key={c.id} value={c.id}>
              {c.company_name}
            </option>
          ))}
        </select>
        {errors.company_id && (
          <p id="company_id-error" className="mt-1 text-sm text-red-600" role="alert">
            {errors.company_id.message}
          </p>
        )}
      </div>

      {/* Address Line */}
      <div>
        <label htmlFor="address_line" className="block text-sm font-medium text-gray-700">
          Address Line
        </label>
        <input
          id="address_line"
          type="text"
          {...register('address_line')}
          className="mt-1 block w-full rounded border border-gray-300 px-3 py-2 text-sm focus:border-blue-500 focus:ring-1 focus:ring-blue-500"
        />
      </div>

      {/* District */}
      <div>
        <label htmlFor="district" className="block text-sm font-medium text-gray-700">
          District
        </label>
        <input
          id="district"
          type="text"
          {...register('district')}
          className="mt-1 block w-full rounded border border-gray-300 px-3 py-2 text-sm focus:border-blue-500 focus:ring-1 focus:ring-blue-500"
        />
      </div>

      {/* Province */}
      <div>
        <label htmlFor="province" className="block text-sm font-medium text-gray-700">
          Province
        </label>
        <input
          id="province"
          type="text"
          {...register('province')}
          className="mt-1 block w-full rounded border border-gray-300 px-3 py-2 text-sm focus:border-blue-500 focus:ring-1 focus:ring-blue-500"
        />
      </div>

      {/* Postal Code */}
      <div>
        <label htmlFor="postal_code" className="block text-sm font-medium text-gray-700">
          Postal Code
        </label>
        <input
          id="postal_code"
          type="text"
          {...register('postal_code')}
          aria-invalid={!!errors.postal_code}
          aria-describedby={errors.postal_code ? 'postal_code-error' : undefined}
          placeholder="10500"
          className="mt-1 block w-full rounded border border-gray-300 px-3 py-2 text-sm focus:border-blue-500 focus:ring-1 focus:ring-blue-500"
        />
        {errors.postal_code && (
          <p id="postal_code-error" className="mt-1 text-sm text-red-600" role="alert">
            {errors.postal_code.message}
          </p>
        )}
      </div>

      {/* Mutation error */}
      {createLocation.error && (
        <p className="text-sm text-red-600" role="alert">
          {createLocation.error.message}
        </p>
      )}

      {/* Submit */}
      <button
        type="submit"
        disabled={isSubmitting || createLocation.isPending}
        className="rounded bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed"
      >
        {createLocation.isPending ? 'Creating…' : 'Create Location'}
      </button>
    </form>
  );
}
