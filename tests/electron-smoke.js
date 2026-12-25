'use strict';
/*
 * Headless Electron smoke test.
 * Run: xvfb-run -a npm run test:electron
 * Loads the real app window (hidden), checks the update UI exists,
 * Auto Mode engine answers, and the sheet preview renders.
 * It does NOT test Windows auto-update installation (impossible here).
 */
const { app, BrowserWindow, ipcMain } = require('electron');
const path = require('path');

app.disableHardwareAcceleration();
// Minimal IPC stand-ins so renderer init runs exactly as in the real app.
ipcMain.handle('app:version', () => '1.3.1');
ipcMain.handle('update:getState', () => ({
  status: 'idle', currentVersion: '1.3.1', availableVersion: null,
  percent: null, message: 'Update check karne ke liye button dabayein.', manual: false
}));
ipcMain.handle('db:status', () => null);

app.whenReady().then(async () => {
  const win = new BrowserWindow({
    show: false,
    width: 1200,
    height: 850,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      preload: path.join(__dirname, '..', 'preload.js')
    }
  });
  try {
    await win.loadFile(path.join(__dirname, '..', 'app', 'index.html'));
    const result = await win.webContents.executeJavaScript(`(function(){
      var loan = window.__MSM__.parseAutoLine('Loan Mr. Talha Islam Director Finance 50000');
      var noName = window.__MSM__.parseAutoLine('Personal Loan Agaist Salary 50000');
      /* Increment sheet through the real Auto Mode UI (Talha, 24 Dec 2026) */
      document.getElementById('autoLine').value =
        'Annual increment Ali Akhtar Students Affairs Incharge current salary 60000 increment 5000 January 2027';
      document.getElementById('btnAutoMake').click();
      return {
        title: document.title,
        versionLabel: document.getElementById('appVersion').textContent,
        hasUpdateButton: !!document.getElementById('btnCheckUpdate'),
        hasUpdateBanner: !!document.getElementById('updateBanner'),
        updateStatus: document.getElementById('updateStatus').textContent,
        hasElectronAPI: !!(window.electronAPI && window.electronAPI.checkForUpdates),
        loanSubject: loan.subject,
        noNameSubject: noName.subject,
        sheetVisible: !!document.getElementById('sheet'),
        purposeType: document.getElementById('fPurposeType').value,
        incSubject: document.getElementById('pSubject').textContent,
        incPoint1: document.getElementById('pPoint1').textContent,
        incPoint2: document.getElementById('pPoint2').textContent,
        incDetails: document.getElementById('pDetailPoints').textContent,
        prepSign: document.getElementById('signBoxPrep').textContent,
        apprSign: document.getElementById('signBoxAppr').textContent,
        curSalary: document.getElementById('fCurSalary').value,
        incAmount: document.getElementById('fIncAmount').value,
        newSalary: document.getElementById('fNewSalary').value,
        effMonth: document.getElementById('fEffMonth').value
      };
    })()`);
    /* Increment sample sheet must print on exactly ONE A4 page,
       signatures included. */
    const pdf = await win.webContents.printToPDF({
      pageSize: 'A4', printBackground: true,
      margins: { marginType: 'none' }
    });
    const ali = await win.webContents.executeJavaScript(`(function(){
      document.getElementById('autoLine').value =
        'Annual increment Mr. Ali Akhtar In-charge Student Affairs service 4 years last increment 2.5 years ago application dated 23 December 2026';
      document.getElementById('btnAutoMake').click();
      return {
        subject: document.getElementById('pSubject').textContent,
        point1: document.getElementById('pPoint1').textContent,
        point2: document.getElementById('pPoint2').textContent,
        details: document.getElementById('pDetailPoints').textContent,
        amount: document.getElementById('fAmount').value,
        service: document.getElementById('fServiceYears').value,
        lastInc: document.getElementById('fLastIncrement').value,
        appDate: document.getElementById('fAppDate').value
      };
    })()`);
    result.ali = ali;
    const aliPdf = await win.webContents.printToPDF({
      pageSize: 'A4', printBackground: true, margins: { marginType: 'none' }
    });
    result.aliPdfPages = (aliPdf.toString('latin1').match(/\/Type\s*\/Page[^s]/g) || []).length;
    const pdfText = pdf.toString('latin1');
    result.pdfPages = (pdfText.match(/\/Type\s*\/Page[^s]/g) || []).length;
    result.pdfBytes = pdf.length;
    console.log(JSON.stringify(result, null, 2));
    const ok = result.hasUpdateButton && result.hasUpdateBanner && result.hasElectronAPI
      && /Mr\. Talha Islam, Director Finance/.test(result.loanSubject)
      && !/Mr\.|Agaist/.test(result.noNameSubject)
      && result.sheetVisible
      && result.purposeType === 'increment'
      && result.incSubject === 'Annual Increment in Salary of Ali Akhtar, Students Affairs Incharge — Rs. 5,000/- per Month'
      && !/sum of Rs/i.test(result.incPoint1)
      && /present salary is Rs\. 60,000\/-/.test(result.incPoint1)
      && /Rupees Five Thousand only/.test(result.incPoint1)
      && /Rs\. 65,000\/- per month with effect from January 2027/.test(result.incPoint1)
      && !/above-mentioned amount/i.test(result.incPoint1 + result.incPoint2)
      && /Accountant/.test(result.prepSign)
      && /Managing Director/.test(result.apprSign)
      && result.curSalary === '60000' && result.incAmount === '5000'
      && result.newSalary === '65000' && result.effMonth === 'January 2027'
      && result.pdfPages === 1
      && result.ali.subject === 'Annual Increment in Salary — Mr. Ali Akhtar, In-charge Student Affairs'
      && /application dated 23 December 2026/.test(result.ali.point1)
      && /last four years/.test(result.ali.point1)
      && /two and a half years ago/.test(result.ali.point1)
      && /reasonable annual increment/.test(result.ali.point2)
      && !/Rs\.|sum of|above-mentioned amount/.test(
           result.ali.subject + result.ali.point1 + result.ali.point2 + result.ali.details)
      && result.ali.service === '4' && result.ali.lastInc === '2.5'
      && result.ali.appDate === '23 December 2026'
      && result.aliPdfPages === 1;
    if (!ok) throw new Error('Electron smoke assertions failed');
    console.log('ELECTRON SMOKE PASS');
    app.exit(0);
  } catch (error) {
    console.error('ELECTRON SMOKE FAILURE:', error && error.stack ? error.stack : error);
    app.exit(1);
  }
});
