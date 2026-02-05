// Background service worker for QA Agent Extension

let ws = null;
let backendUrl = null;
let offscreenDocument = null;
let isConnecting = false; // Prevent duplicate connection attempts

// Load backend URL from storage
async function loadBackendUrl() {
  const result = await chrome.storage.sync.get(['backendUrl']);
  return result.backendUrl || 'ws://localhost:3000';
}

// Connect to backend WebSocket
async function connectToBackend() {
  // Prevent duplicate connection attempts
  if (isConnecting || (ws && ws.readyState === WebSocket.OPEN)) {
    return;
  }

  backendUrl = await loadBackendUrl();

  if (!backendUrl) {
    console.log('Backend URL not configured. Please set it in extension options.');
    return;
  }

  isConnecting = true;

  try {
    // Close existing connection if any
    if (ws) {
      ws.close();
      ws = null;
    }

    console.log('Attempting to connect to backend at:', backendUrl);
    ws = new WebSocket(backendUrl);

    ws.onopen = () => {
      console.log('Connected to backend:', backendUrl);
      isConnecting = false;
    };

    ws.onmessage = (event) => {
      try {
        const message = JSON.parse(event.data);
        handleMessage(message);
      } catch (error) {
        console.error('Error parsing message:', error);
      }
    };

    ws.onclose = (event) => {
      console.log('Disconnected from backend. Code:', event.code, 'Reason:', event.reason);
      ws = null;
      isConnecting = false;
      // Attempt to reconnect after 5 seconds (only if not manually closed)
      setTimeout(() => {
        if (!ws || ws.readyState === WebSocket.CLOSED) {
          connectToBackend();
        }
      }, 5000);
    };

    ws.onerror = (error) => {
      console.error('WebSocket error connection to', backendUrl, ':', error);
      isConnecting = false;
    };
  } catch (error) {
    console.error('Failed to connect to backend:', error);
    isConnecting = false;
  }
}

// Handle incoming messages from backend
async function handleMessage(message) {
  console.log('Received message:', message.type);

  switch (message.type) {
    case 'observe':
      await handleObserve(message);
      break;
    case 'act':
      await handleAct(message);
      break;
    case 'stop':
    case 'pause':
      // Handle stop/pause
      console.log('Received stop/pause command');
      break;
    default:
      console.warn('Unknown message type:', message.type);
  }
}

// Ensure offscreen document exists for image processing
async function ensureOffscreenDocument() {
  if (offscreenDocument) {
    return;
  }

  try {
    // Check if offscreen document already exists
    const clients = await chrome.offscreen.hasDocument();
    if (clients) {
      offscreenDocument = true;
      return;
    }

    // Create offscreen document
    await chrome.offscreen.createDocument({
      url: 'offscreen.html',
      reasons: ['DOM_SCRAPING'],
      justification: 'Image processing for screenshot resizing',
    });
    offscreenDocument = true;
  } catch (error) {
    console.error('Failed to create offscreen document:', error);
    throw error;
  }
}

// Handle observe request
async function handleObserve(message) {
  const { messageId, requestId } = message;

  try {
    await ensureOffscreenDocument();

    // Get active tab
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });

    if (!tab) {
      throw new Error('No active tab found');
    }

    const url = tab.url;

    // Capture visible tab
    const dataUrl = await chrome.tabs.captureVisibleTab(null, {
      format: 'png',
    });

    // Validate screenshot was captured
    if (!dataUrl || !dataUrl.startsWith('data:image/')) {
      throw new Error('Failed to capture screenshot: invalid data URL');
    }

    // Send to offscreen document for processing
    const processedImage = await new Promise((resolve, reject) => {
      const timeout = setTimeout(() => {
        reject(new Error('Image processing timeout'));
      }, 10000);

      chrome.runtime.sendMessage({
        type: 'processImage',
        dataUrl: dataUrl,
        maxSize: 1280,
        quality: 0.7,
      }, (response) => {
        clearTimeout(timeout);
        if (chrome.runtime.lastError) {
          reject(new Error(chrome.runtime.lastError.message));
        } else if (response && response.error) {
          reject(new Error(response.error));
        } else if (response && response.base64) {
          resolve(response);
        } else {
          reject(new Error('Invalid response from offscreen document'));
        }
      });
    });

    sendToBackend({
      type: 'observeResult',
      messageId: messageId,
      requestId: requestId,
      screenshot: processedImage.base64,
      url: url,
    });
  } catch (error) {
    console.error('Observe error:', error);
    sendToBackend({
      type: 'observeResult',
      messageId: messageId,
      requestId: requestId,
      error: error.message,
      screenshot: null,
      url: null,
    });
  }
}

// Handle act request
async function handleAct(message) {
  const { messageId, requestId, action } = message;

  try {
    // Get active tab
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });

    if (!tab) {
      throw new Error('No active tab found');
    }

    // Inject content script to execute action
    const results = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: executeActionInPage,
      args: [action],
    });

    const result = results[0]?.result || { ok: false, error: 'No result from script execution' };

    sendToBackend({
      type: 'actResult',
      messageId: messageId,
      requestId: requestId,
      ok: result.ok,
      error: result.error,
    });
  } catch (error) {
    console.error('Act error:', error);
    sendToBackend({
      type: 'actResult',
      messageId: messageId,
      requestId: requestId,
      ok: false,
      error: error.message,
    });
  }
}

// Function to execute in page context
function executeActionInPage(action) {
  try {
    switch (action.type) {
      case 'click':
        const element = document.elementFromPoint(action.x, action.y);
        if (!element) {
          throw new Error(`No element at (${action.x}, ${action.y})`);
        }
        if (element.focus) element.focus();
        const clickEvent = new MouseEvent('click', {
          view: window,
          bubbles: true,
          cancelable: true,
          clientX: action.x,
          clientY: action.y,
        });
        element.dispatchEvent(clickEvent);
        return { ok: true };

      case 'type':
        const activeElement = document.activeElement || document.body;
        if (activeElement.value !== undefined) {
          activeElement.value = action.text;
          activeElement.dispatchEvent(new Event('input', { bubbles: true }));
          activeElement.dispatchEvent(new Event('change', { bubbles: true }));
        } else if (activeElement.textContent !== undefined) {
          activeElement.textContent = action.text;
        } else if (activeElement.isContentEditable) {
          activeElement.textContent = action.text;
        }
        return { ok: true };

      case 'scroll':
        // Configurable scroll amount (default 300px, can be overridden via action.scrollAmount)
        const scrollAmount = action.scrollAmount || 300;
        switch (action.direction) {
          case 'down':
            window.scrollBy(0, scrollAmount);
            break;
          case 'up':
            window.scrollBy(0, -scrollAmount);
            break;
          case 'right':
            window.scrollBy(scrollAmount, 0);
            break;
          case 'left':
            window.scrollBy(-scrollAmount, 0);
            break;
          default:
            throw new Error(`Unknown scroll direction: ${action.direction}`);
        }
        return { ok: true };

      case 'navigate':
        window.location.href = action.url;
        return { ok: true };

      default:
        return { ok: false, error: `Unknown action type: ${action.type}` };
    }
  } catch (error) {
    return { ok: false, error: error.message };
  }
}

// Send message to backend
function sendToBackend(message) {
  if (ws && ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(message));
  } else {
    console.error('WebSocket not connected');
  }
}

// Listen for storage changes (backend URL update)
chrome.storage.onChanged.addListener((changes, areaName) => {
  if (areaName === 'sync' && changes.backendUrl) {
    console.log('Backend URL changed, reconnecting...');
    if (ws) {
      ws.close();
    }
    connectToBackend();
  }
});

// Initialize connection on startup
connectToBackend();
