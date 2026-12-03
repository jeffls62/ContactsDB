// Test only: runs the Tesseract worker the way it runs inside the installed app, where it sees
// process.versions.electron and treats file paths as web addresses (the cause of the 0.1.1 hang).
Object.defineProperty(process.versions, 'electron', { value: '45.0.0', enumerable: true });
require('tesseract.js/src/worker-script/node/index.js');
