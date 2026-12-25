// Google Drive integration via Google Identity Services + REST API
// No backend needed — runs entirely in the browser.

const SCOPES = 'https://www.googleapis.com/auth/drive.file';
const DISCOVERY_DOC = 'https://www.googleapis.com/discovery/v1/apis/drive/v3/rest';

const TOKEN_STORAGE_KEY = 'sd_gdrive_token';

function loadStoredToken() {
  try {
    const raw = localStorage.getItem(TOKEN_STORAGE_KEY);
    if (!raw) return { token: null, expiry: 0 };
    const parsed = JSON.parse(raw);
    if (parsed?.token && Number(parsed.expiry) > Date.now() + 15000) {
      return { token: parsed.token, expiry: Number(parsed.expiry) };
    }
    localStorage.removeItem(TOKEN_STORAGE_KEY);
  } catch { /* ignore */ }
  return { token: null, expiry: 0 };
}

function saveStoredToken(token, expiresInSec) {
  accessToken = token;
  tokenExpiry = Date.now() + ((Number(expiresInSec) || 3500) * 1000);
  try {
    localStorage.setItem(TOKEN_STORAGE_KEY, JSON.stringify({ token: accessToken, expiry: tokenExpiry }));
  } catch { /* ignore */ }
}

const _initTok = loadStoredToken();
let tokenClient = null;
let accessToken = _initTok.token;
let tokenExpiry = _initTok.expiry;

// Dynamically load Google Identity Services script
function loadGIS() {
  return new Promise((resolve, reject) => {
    if (window.google?.accounts?.oauth2) {
      resolve();
      return;
    }
    const script = document.createElement('script');
    script.src = 'https://accounts.google.com/gsi/client';
    script.onload = resolve;
    script.onerror = () => reject(new Error('Failed to load Google Identity Services'));
    document.head.appendChild(script);
  });
}

// Initialize the token client with user's Client ID
export async function initGoogleDrive(clientId) {
  await loadGIS();
  return new Promise((resolve) => {
    tokenClient = window.google.accounts.oauth2.initTokenClient({
      client_id: clientId,
      scope: SCOPES,
      callback: (response) => {
        if (response.error) {
          resolve({ success: false, error: response.error });
          return;
        }
        saveStoredToken(response.access_token, response.expires_in);
        resolve({ success: true });
      },
    });
    // Request token immediately
    tokenClient.requestAccessToken({ prompt: 'consent' });
  });
}

// Check if connected and token is valid (restores from localStorage across app restarts)
export function isConnected() {
  if (!accessToken || Date.now() >= tokenExpiry) {
    const stored = loadStoredToken();
    accessToken = stored.token;
    tokenExpiry = stored.expiry;
  }
  return !!accessToken && Date.now() < tokenExpiry;
}

// Silently refresh token (or prompt if needed)
export async function ensureToken(clientId) {
  if (isConnected()) return true;
  if (!clientId) return false;
  await loadGIS();
  return new Promise((resolve) => {
    tokenClient = window.google.accounts.oauth2.initTokenClient({
      client_id: clientId,
      scope: SCOPES,
      callback: (response) => {
        if (response.error) {
          resolve(false);
          return;
        }
        saveStoredToken(response.access_token, response.expires_in);
        resolve(true);
      },
    });
    // Try silent, fallback to prompt
    tokenClient.requestAccessToken({ prompt: '' });
  });
}

// Disconnect
export function disconnect() {
  if (accessToken) {
    window.google?.accounts?.oauth2?.revoke?.(accessToken);
  }
  accessToken = null;
  tokenExpiry = 0;
  tokenClient = null;
  try { localStorage.removeItem(TOKEN_STORAGE_KEY); } catch { /* ignore */ }
}

// Find or create a folder in Google Drive
export async function findOrCreateFolder(folderName) {
  if (!accessToken) throw new Error('Not connected to Google Drive');

  // Search for existing folder
  const searchRes = await fetch(
    `https://www.googleapis.com/drive/v3/files?q=${encodeURIComponent(
      `name='${folderName}' and mimeType='application/vnd.google-apps.folder' and trashed=false`
    )}&fields=files(id,name)`,
    { headers: { Authorization: `Bearer ${accessToken}` } }
  );

  const searchData = await searchRes.json();
  if (searchData.files?.length > 0) {
    return searchData.files[0].id;
  }

  // Create folder
  const createRes = await fetch('https://www.googleapis.com/drive/v3/files', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      name: folderName,
      mimeType: 'application/vnd.google-apps.folder',
    }),
  });

  const folder = await createRes.json();
  return folder.id;
}

// Upload a PDF file to a specific folder
export async function uploadPDF(fileName, pdfBlob, folderId) {
  if (!accessToken) throw new Error('Not connected to Google Drive');

  const metadata = {
    name: fileName,
    mimeType: 'application/pdf',
    parents: folderId ? [folderId] : [],
  };

  // Use multipart upload
  const boundary = '---gstbiller' + Date.now();
  const body =
    `--${boundary}\r\n` +
    'Content-Type: application/json; charset=UTF-8\r\n\r\n' +
    JSON.stringify(metadata) + '\r\n' +
    `--${boundary}\r\n` +
    'Content-Type: application/pdf\r\n' +
    'Content-Transfer-Encoding: base64\r\n\r\n' +
    await blobToBase64(pdfBlob) + '\r\n' +
    `--${boundary}--`;

  const res = await fetch(
    'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,webViewLink',
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': `multipart/related; boundary=${boundary}`,
      },
      body,
    }
  );

  if (!res.ok) {
    const err = await res.json();
    throw new Error(err.error?.message || 'Upload failed');
  }

  return await res.json();
}

function blobToBase64(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const base64 = reader.result.split(',')[1];
      resolve(base64);
    };
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });
}

// Upload a JSON file (e.g. an app backup) to a folder. Same multipart pattern as
// uploadPDF but with application/json. Used by the Backup → "Save to Drive" button.
export async function uploadJSON(fileName, jsonString, folderId) {
  if (!accessToken) throw new Error('Not connected to Google Drive');

  const metadata = {
    name: fileName,
    mimeType: 'application/json',
    parents: folderId ? [folderId] : [],
  };

  const boundary = '---gstbiller-json-' + Date.now();
  const body =
    `--${boundary}\r\n` +
    'Content-Type: application/json; charset=UTF-8\r\n\r\n' +
    JSON.stringify(metadata) + '\r\n' +
    `--${boundary}\r\n` +
    'Content-Type: application/json; charset=UTF-8\r\n\r\n' +
    jsonString + '\r\n' +
    `--${boundary}--`;

  const res = await fetch(
    'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,webViewLink',
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': `multipart/related; boundary=${boundary}`,
      },
      body,
    }
  );

  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error?.message || 'JSON upload failed');
  }
  return await res.json();
}

// Verify Google Drive token + find/create folder and return direct open URL.
export async function testDriveFolder(clientId, folderName = 'GST Billing Invoices') {
  const ok = await ensureToken(clientId);
  if (!ok) throw new Error('Google Drive authorization failed or popup was blocked.');
  const folderId = await findOrCreateFolder(folderName);
  if (!folderId) throw new Error('Could not create or locate folder on Google Drive.');
  return {
    ok: true,
    folderId,
    folderName,
    url: `https://drive.google.com/drive/folders/${folderId}`,
  };
}

// Gzip-compress a JSON backup before uploading (typically saves 80-90% of Drive storage!).
export async function uploadCompressedJSON(fileName, jsonString, folderId) {
  if (!accessToken) throw new Error('Not connected to Google Drive');
  if (typeof CompressionStream === 'undefined') {
    return uploadJSON(fileName, jsonString, folderId);
  }
  const origBytes = new TextEncoder().encode(jsonString).byteLength;
  const gzBlob = await new Response(
    new Blob([jsonString], { type: 'application/json' }).stream().pipeThrough(new CompressionStream('gzip'))
  ).blob();
  const gzName = fileName.endsWith('.gz') ? fileName : `${fileName}.gz`;
  const metadata = {
    name: gzName,
    mimeType: 'application/gzip',
    parents: folderId ? [folderId] : [],
  };
  const boundary = '---gstbiller-gz-' + Date.now();
  const b64 = await blobToBase64(gzBlob);
  const body =
    `--${boundary}\r\n` +
    'Content-Type: application/json; charset=UTF-8\r\n\r\n' +
    JSON.stringify(metadata) + '\r\n' +
    `--${boundary}\r\n` +
    'Content-Type: application/gzip\r\n' +
    'Content-Transfer-Encoding: base64\r\n\r\n' +
    b64 + '\r\n' +
    `--${boundary}--`;
  const res = await fetch(
    'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,webViewLink',
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': `multipart/related; boundary=${boundary}`,
      },
      body,
    }
  );
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error?.message || 'Compressed Drive upload failed');
  }
  const out = await res.json();
  return { ...out, origBytes, compressedBytes: gzBlob.size };
}

// v1.10.6 — audit L6: `listBackupsInFolder()` and `downloadFileText()`
// had no importers. The "Restore from Drive" UI they were built for
// never landed; the current Drive integration is upload-only. Reintroduce
// when the restore-from-Drive feature does.
