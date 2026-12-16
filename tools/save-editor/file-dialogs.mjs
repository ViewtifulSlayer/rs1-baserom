// Native Windows file dialogs for the portable editor. PowerShell runs hidden;
// the selected path is returned as UTF-8 base64 so non-ASCII paths round-trip
// safely through stdout.

import { execFile } from 'node:child_process';
import path from 'node:path';

export const SRM_DIALOG_FILTER = 'Romancing SaGa saves (*.srm)|*.srm|All files (*.*)|*.*';

const OPEN_SCRIPT = `
Add-Type -AssemblyName System.Windows.Forms
$dialog = New-Object System.Windows.Forms.OpenFileDialog
$dialog.Title = $env:RS1_DIALOG_TITLE
$dialog.Filter = $env:RS1_DIALOG_FILTER
$dialog.CheckFileExists = $true
$dialog.Multiselect = $false
$dialog.RestoreDirectory = $true
if ($dialog.ShowDialog() -eq [System.Windows.Forms.DialogResult]::OK) {
  [Console]::Out.Write([Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes($dialog.FileName)))
}
`;

const SAVE_SCRIPT = `
Add-Type -AssemblyName System.Windows.Forms
$dialog = New-Object System.Windows.Forms.SaveFileDialog
$dialog.Title = $env:RS1_DIALOG_TITLE
$dialog.Filter = $env:RS1_DIALOG_FILTER
$dialog.CheckPathExists = $true
$dialog.OverwritePrompt = $true
$dialog.AddExtension = $true
$dialog.DefaultExt = 'srm'
if ($env:RS1_DIALOG_NAME) { $dialog.FileName = $env:RS1_DIALOG_NAME }
if ($dialog.ShowDialog() -eq [System.Windows.Forms.DialogResult]::OK) {
  [Console]::Out.Write([Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes($dialog.FileName)))
}
`;

function runDialog(script, env) {
  if (process.platform !== 'win32') {
    return Promise.reject(new Error('Native file dialogs are only available in the Windows editor.'));
  }
  return new Promise((resolve, reject) => {
    execFile(
      'powershell.exe',
      ['-NoProfile', '-STA', '-Command', script],
      {
        windowsHide: true,
        env: { ...process.env, ...env },
        encoding: 'utf8',
        maxBuffer: 1024 * 1024
      },
      (error, stdout, stderr) => {
        if (error) {
          if (error.code === 'ENOENT') {
            reject(new Error('Windows PowerShell was not found, so the native file dialog is unavailable.'));
          } else {
            reject(new Error((stderr && stderr.trim()) || error.message));
          }
          return;
        }
        const encoded = String(stdout ?? '').trim();
        if (!encoded) {
          resolve(null);
          return;
        }
        try {
          resolve(Buffer.from(encoded, 'base64').toString('utf8'));
        } catch {
          reject(new Error('The file dialog returned an unreadable path.'));
        }
      }
    );
  });
}

export function openSaveFileDialog() {
  return runDialog(OPEN_SCRIPT, {
    RS1_DIALOG_TITLE: 'Open Romancing SaGa save',
    RS1_DIALOG_FILTER: SRM_DIALOG_FILTER
  });
}

export function chooseSaveDestination(suggestedName = 'edited.srm') {
  const safeName = path.basename(String(suggestedName || 'edited.srm'));
  return runDialog(SAVE_SCRIPT, {
    RS1_DIALOG_TITLE: 'Save Romancing SaGa save',
    RS1_DIALOG_FILTER: SRM_DIALOG_FILTER,
    RS1_DIALOG_NAME: safeName.toLowerCase().endsWith('.srm') ? safeName : `${safeName}.srm`
  });
}
