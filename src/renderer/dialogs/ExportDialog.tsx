import { api } from '../../ui-shared/api';
import { Dialog } from '../fields';
import { reportError, toast } from '../App';
import { downloadFile } from '../download';

/** File → Export All Contacts… / Export Territories…: everything, as Excel or CSV. */
export function ExportDialog({ what, onClose }: { what: 'contacts' | 'territories'; onClose: () => void }) {
  const go = async (format: 'csv' | 'xlsx') => {
    try {
      downloadFile(await (what === 'contacts' ? api.exportContacts(format) : api.exportTerritories(format)));
      toast(`Saved ${what === 'contacts' ? 'contacts' : 'territories'} as ${format === 'csv' ? 'CSV' : 'Excel'}.`);
      onClose();
    } catch (err) {
      reportError(err);
    }
  };
  return (
    <Dialog title={what === 'contacts' ? 'Export All Contacts' : 'Export Territories'} onClose={onClose} footer={<button className="btn" onClick={onClose}>Cancel</button>}>
      <p>{what === 'contacts' ? 'Every contact, with its types and lists.' : 'The whole territory table.'} Choose a format:</p>
      <div className="inline">
        <button className="btn primary" onClick={() => void go('xlsx')}>Excel (.xlsx)</button>
        <button className="btn" onClick={() => void go('csv')}>CSV (.csv)</button>
      </div>
    </Dialog>
  );
}
