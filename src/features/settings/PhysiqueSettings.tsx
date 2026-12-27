import { useContext } from 'react';
import { RowOpenContext } from '../../components/Group/rowOpen';
import { useAppState } from '../../core/state/useAppStore';
import type { UserProfile } from '../../core/validation/profile';
import { emphasisKey, physiqueEmphasis } from '../../engine/volume/physique';
import { PhysiqueDay } from '../profile/PhysiqueDay';
import type { EditorProps } from '../profile/editors/EditorProps';
import { PhysiqueEditor } from '../profile/editors/PhysiqueEditor';
import { usePhysiqueAhead } from '../profile/usePhysiqueAhead';
import { usePlannedSets } from '../profile/usePlannedSets';

const asked = (profile: UserProfile) => emphasisKey(physiqueEmphasis(profile));

/**
 * The Physique Goal's editor in its row, with what the lifter's own plan gives each muscle, and what
 * the goal changes of today and the week ahead: chosen here, it is on the plan a moment later.
 */
export function PhysiqueSettings({ draft, onChange }: EditorProps) {
  const open = useContext(RowOpenContext);
  const { profile } = useAppState();
  const planned = usePlannedSets(draft.profile, open);
  const week = usePhysiqueAhead(open);
  // Until the choice is saved, today's plan is still the one before it.
  const saved = profile !== null && asked(profile) === asked(draft.profile);
  return (
    <PhysiqueEditor
      draft={draft}
      onChange={onChange}
      planned={planned}
      day={
        <PhysiqueDay
          profile={draft.profile}
          week={saved ? week : { today: null, ahead: null, done: false }}
          aim={false}
        />
      }
    />
  );
}
