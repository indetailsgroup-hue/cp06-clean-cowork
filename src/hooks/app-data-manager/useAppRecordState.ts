import { useState } from 'react';
import type { FormRecord } from '../../types';

export function useAppRecordState() {
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [deleteConfirmIdx, setDeleteConfirmIdx] = useState<number | null>(null);
  const [editRowIdx, setEditRowIdx] = useState<number | null>(null);
  const [editData, setEditData] = useState<FormRecord | null>(null);

  const resetTransientState = () => {
    setDeleteConfirmIdx(null);
    setEditRowIdx(null);
    setEditData(null);
  };

  const closeModal = () => {
    setIsModalOpen(false);
    setEditData(null);
    setEditRowIdx(null);
  };

  const openCreateModal = () => {
    setEditData(null);
    setEditRowIdx(null);
    setIsModalOpen(true);
  };

  const openEditModal = (index: number, rawData: FormRecord[]) => {
    setEditRowIdx(index);
    setEditData(rawData[index] ?? null);
    setIsModalOpen(true);
  };

  const cancelDelete = () => setDeleteConfirmIdx(null);

  return {
    isModalOpen,
    deleteConfirmIdx,
    editRowIdx,
    editData,
    setDeleteConfirmIdx,
    resetTransientState,
    closeModal,
    openCreateModal,
    openEditModal,
    cancelDelete,
  };
}