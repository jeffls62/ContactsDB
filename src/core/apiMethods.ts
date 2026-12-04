// Kept separate from api.ts so the screens can import it without pulling in database code.

/** API calls that only read data (everything else may change data). */
export const READ_ONLY_METHODS: ReadonlySet<string> = new Set([
  'appInfo', 'undoState', 'settings', 'listContacts', 'getContact', 'companyMatch', 'parseSignature', 'checkValues', 'contactProblems', 'checkData', 'readSignatureImage', 'lookupAddress',
  'listTypes', 'listReps', 'listSalespeople', 'listTerritories', 'repForCounty', 'emailList', 'emailListCsv', 'countContacts',
  'countTerritories', 'listLists', 'getList', 'listMembers', 'countMatching', 'contactLists', 'listsThatWouldSend',
  'readImportFile', 'matchColumns', 'listPresets', 'builtinPresets', 'detectPreset', 'previewImport', 'countHeld', 'listHeld', 'exportContacts', 'exportTerritories',
]);
