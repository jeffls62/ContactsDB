import { api } from '../../ui-shared/api';
import { Dialog } from '../fields';
import { reportError, toast } from '../App';
import { downloadFile } from '../download';

/** File → Export All Contacts… / Export Territories…: everything, as Excel or CSV. */
export function ExportDialog({ what, onClose }: { what: 'contacts' | 'territories'; onClose: () => void }) {
  const go = async (format: 'csv' | 'xlsx' | 'google' | 'outlook') => {
    try {
      downloadFile(await (what === 'contacts' ? api.exportContacts(format) : api.exportTerritories(format as 'csv' | 'xlsx')));
      toast(`Saved ${what === 'contacts' ? 'contacts' : 'territories'} as ${{ csv: 'CSV', xlsx: 'Excel', google: 'a Google Contacts CSV', outlook: 'an Outlook CSV' }[format]}.`);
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
      {what === 'contacts' && (
        <>
          <p style={{ marginTop: 14 }}>Or a file that another service can import:</p>
          <div className="inline">
            <button className="btn" onClick={() => void go('google')}>For Google Contacts (.csv)</button>
            <button className="btn" onClick={() => void go('outlook')}>For Outlook (.csv)</button>
          </div>
          <p className="hint">These use the other service's column names and keep only what it has a place for (name, company, title, email, phones, address, web site, notes). Google gets your lists as Labels; Outlook gets your types as Categories.</p>
        </>
      )}
    </Dialog>
  );
}
