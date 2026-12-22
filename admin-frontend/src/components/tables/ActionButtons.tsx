/**
 * ActionButtons Component
 *
 * Renders the Edit/Delete pair in a table cell, as row actions (#1099): 32px
 * frameless icon buttons, each with a tooltip and an accessible name, the same
 * as on every other list.
 *
 * Usage:
 * <ActionButtons
 *   onEdit={() => openEditModal(item)}
 *   onDelete={() => handleDelete(item)}
 *   editLabel="Edit Pils"
 *   deleteLabel="Delete Pils"
 *   editTestId="products-edit-button-123"
 *   deleteTestId="products-delete-button-123"
 * />
 */

import { useTranslation } from 'react-i18next'
import { EditIcon, TrashIcon } from '../icons'
import { tableSpacing } from '../../styles/tableTokens'
import { RowActionButton, RowActions } from './RowActionButton'

interface ActionButtonsProps {
  onEdit?: () => void
  onDelete?: () => void
  /** Accessible names; default to the generic "Edit"/"Delete". */
  editLabel?: string
  deleteLabel?: string
  editTestId?: string
  deleteTestId?: string
  cellTestId?: string
}

export function ActionButtons({
  onEdit,
  onDelete,
  editLabel,
  deleteLabel,
  editTestId,
  deleteTestId,
  cellTestId,
}: ActionButtonsProps) {
  const { t } = useTranslation()

  return (
    <td data-testid={cellTestId} style={{ padding: tableSpacing.cellPadding, textAlign: 'right' }}>
      <RowActions>
        {onEdit && (
          <RowActionButton
            testId={editTestId}
            onClick={onEdit}
            label={editLabel ?? t('common.edit')}
            title={t('common.edit')}
            icon={<EditIcon size={16} />}
          />
        )}
        {onDelete && (
          <RowActionButton
            testId={deleteTestId}
            onClick={onDelete}
            tone="danger"
            label={deleteLabel ?? t('common.delete')}
            title={t('common.delete')}
            icon={<TrashIcon size={16} />}
          />
        )}
      </RowActions>
    </td>
  )
}
