import { afterEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { AppRecordModal } from './AppRecordModal';
import { createModalCallbacks } from '../../test/factories';

const formModalMock = vi.fn();

vi.mock('./FormModal', () => ({
  FormModal: (props: Record<string, unknown>) => {
    formModalMock(props);
    return <div>form-modal</div>;
  },
}));

afterEach(() => {
  formModalMock.mockReset();
});

describe('AppRecordModal', () => {
  it('uses create config when there is no edit data', () => {
    const { onClose, onSubmit } = createModalCallbacks();

    render(
      <AppRecordModal
        isOpen
        onClose={onClose}
        onSubmit={onSubmit}
        activeTab="recipe"
        ingredientRows={[]}
        menuRows={[{ id: 'MN-001', name: 'ข้าวไก่', category: 'อาหารหลัก', price: 89, cost: 30, margin: '66.3%' }]}
        editData={null}
      />,
    );

    expect(screen.queryByText('form-modal')).not.toBeNull();
    expect(formModalMock).toHaveBeenCalledTimes(1);
    expect(formModalMock.mock.calls[0][0]).toMatchObject({
      activeTab: 'recipe',
      config: expect.objectContaining({ title: expect.any(String) }),
      editData: null,
      ingredientOptions: [],
    });
  });

  it('prefers edit config when edit data exists', () => {
    const { onClose, onSubmit } = createModalCallbacks();

    render(
      <AppRecordModal
        isOpen
        onClose={onClose}
        onSubmit={onSubmit}
        activeTab="recipe"
        ingredientRows={[]}
        menuRows={[{ id: 'MN-001', name: 'ข้าวไก่', category: 'อาหารหลัก', price: 89, cost: 30, margin: '66.3%' }]}
        editData={{ menu: 'ข้าวไก่' }}
      />,
    );

    expect(formModalMock.mock.calls[0][0]).toMatchObject({
      config: expect.objectContaining({ title: expect.stringMatching(/แก้ไข/i) }),
      editData: { menu: 'ข้าวไก่' },
    });
  });

  it('falls back to create config when an edit config is missing for the active tab', () => {
    const { onClose, onSubmit } = createModalCallbacks();

    render(
      <AppRecordModal
        isOpen
        onClose={onClose}
        onSubmit={onSubmit}
        activeTab="purchase"
        ingredientRows={[]}
        menuRows={[]}
        editData={{ menu: 'ข้าวไก่' }}
      />,
    );

    expect(formModalMock.mock.calls[0][0]).toMatchObject({
      config: expect.objectContaining({ title: expect.stringMatching(/แก้ไข/i) }),
    });
  });
});