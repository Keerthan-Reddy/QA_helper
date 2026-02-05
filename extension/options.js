// Options page script for QA Agent Extension

document.addEventListener('DOMContentLoaded', async () => {
  // Load saved backend URL
  const result = await chrome.storage.sync.get(['backendUrl']);
  if (result.backendUrl) {
    document.getElementById('backendUrl').value = result.backendUrl;
  } else {
    document.getElementById('backendUrl').value = 'ws://localhost:3000';
  }

  // Handle form submission
  document.getElementById('optionsForm').addEventListener('submit', async (e) => {
    e.preventDefault();

    const backendUrl = document.getElementById('backendUrl').value.trim();
    const statusDiv = document.getElementById('status');

    // Validate URL format
    if (!backendUrl.startsWith('ws://') && !backendUrl.startsWith('wss://')) {
      statusDiv.className = 'status error';
      statusDiv.textContent = 'URL must start with ws:// or wss://';
      return;
    }

    try {
      await chrome.storage.sync.set({ backendUrl });
      statusDiv.className = 'status success';
      statusDiv.textContent = 'Backend URL saved successfully! The extension will reconnect automatically.';

      // Clear status after 3 seconds
      setTimeout(() => {
        statusDiv.className = 'status';
        statusDiv.textContent = '';
      }, 3000);
    } catch (error) {
      statusDiv.className = 'status error';
      statusDiv.textContent = 'Error saving backend URL: ' + error.message;
    }
  });
});
