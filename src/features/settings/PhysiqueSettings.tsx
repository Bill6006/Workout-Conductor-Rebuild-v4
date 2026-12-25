import { useContext } from 'react';
import { RowOpenContext } from '../../components/Group/rowOpen';
import type { EditorProps } from '../profile/editors/EditorProps';
import { PhysiqueEditor } from '../profile/editors/PhysiqueEditor';
import { usePlannedSets } from '../profile/usePlannedSets';

/** The Physique Goal's editor in its row, with what the lifter's own plan gives each muscle. */
export function PhysiqueSettings({ draft, onChange }: EditorProps) {
  const open = useContext(RowOpenContext);
  const planned = usePlannedSets(draft.profile, open);
  return <PhysiqueEditor draft={draft} onChange={onChange} planned={planned} />;
}
