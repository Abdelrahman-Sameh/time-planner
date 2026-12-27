/* Lists a Google Drive folder as a CSV for the planner. Run it at script.google.com with the account
 * that can open the folder. Needs: Services > + > Drive API (v3).
 * It reads names, lengths and links, and creates one file: drive-plan.csv. Nothing else is changed. */
function listCourse() {
  const ROOT = 'PASTE_FOLDER_ID_HERE';
  const FOLDER = 'application/vnd.google-apps.folder';
  const SHORTCUT = 'application/vnd.google-apps.shortcut';
  const rows = [['title', 'category', 'length', 'type', 'link']];
  const seen = {};

  function walk(id, path) {
    if (seen[id]) return; // shortcuts can form loops
    seen[id] = true;
    const items = [];
    let token;
    do {
      const r = Drive.Files.list({
        q: `'${id}' in parents and trashed = false`, pageSize: 1000, pageToken: token,
        supportsAllDrives: true, includeItemsFromAllDrives: true,
        fields: 'nextPageToken, files(id,name,mimeType,webViewLink,shortcutDetails,videoMediaMetadata(durationMillis))'
      });
      items.push(...(r.files || []));
      token = r.nextPageToken;
    } while (token);
    items.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
    for (const f of items) {
      const target = f.mimeType === SHORTCUT ? f.shortcutDetails : null;
      const mime = target ? target.targetMimeType : f.mimeType;
      if (mime === FOLDER) { walk(target ? target.targetId : f.id, path.concat(f.name)); continue; }
      const ms = Number((f.videoMediaMetadata || {}).durationMillis || 0);
      const type = mime.startsWith('video/') ? 'video' : mime.startsWith('audio/') ? 'audio'
        : mime === 'application/pdf' ? 'book' : 'document';
      rows.push([path.slice(1).concat(f.name).join(' / '), path[0] || 'Drive',
        ms ? Math.max(1, Math.round(ms / 60000)) + 'm' : '', type, f.webViewLink || '']);
    }
  }

  walk(ROOT, []);
  const csv = rows.map(r => r.map(c => '"' + String(c).replace(/"/g, '""') + '"').join(',')).join('\n');
  const url = DriveApp.createFile('drive-plan.csv', csv, 'text/csv').getUrl();
  console.log((rows.length - 1) + ' files listed. Download it here: ' + url);
}
