// WebSocket handler for extension communication with messageId/requestId correlation

let extensionConnection = null;
const pendingRequests = new Map(); // requestId -> { resolve, reject, timeout }

// Set the extension connection
export function setExtensionConnection(ws) {
  extensionConnection = ws;
}

// Clear the extension connection
export function clearExtensionConnection(ws) {
  if (extensionConnection === ws) {
    extensionConnection = null;
  }
}

// Check if extension is connected
export function isExtensionConnected() {
  return extensionConnection !== null && extensionConnection.readyState === 1; // WebSocket.OPEN
}

// Generate unique IDs
let messageIdCounter = 0;
let requestIdCounter = 0;

export function generateMessageId() {
  return `msg_${Date.now()}_${++messageIdCounter}`;
}

export function generateRequestId() {
  return `req_${Date.now()}_${++requestIdCounter}`;
}

// Send message to extension and wait for response
export function sendRequest(message, timeoutMs = 10000) {
  return new Promise((resolve, reject) => {
    if (!isExtensionConnected()) {
      reject(new Error('Extension not connected'));
      return;
    }

    const requestId = message.requestId || generateRequestId();
    const messageId = message.messageId || generateMessageId();

    const fullMessage = {
      ...message,
      messageId,
      requestId,
    };

    // Set up timeout
    const timeout = setTimeout(() => {
      pendingRequests.delete(requestId);
      reject(new Error(`Request timeout after ${timeoutMs}ms`));
    }, timeoutMs);

    // Store pending request
    pendingRequests.set(requestId, {
      resolve: (data) => {
        clearTimeout(timeout);
        pendingRequests.delete(requestId);
        resolve(data);
      },
      reject: (error) => {
        clearTimeout(timeout);
        pendingRequests.delete(requestId);
        reject(error);
      },
    });

    // Send message
    try {
      extensionConnection.send(JSON.stringify(fullMessage));
    } catch (error) {
      clearTimeout(timeout);
      pendingRequests.delete(requestId);
      reject(error);
    }
  });
}

// Handle incoming message from extension
export function handleExtensionMessage(data) {
  const { type, requestId, messageId } = data;

  // If this is a response to a pending request
  if (requestId && pendingRequests.has(requestId)) {
    const { resolve, reject } = pendingRequests.get(requestId);

    if (type === 'observeResult' || type === 'actResult') {
      resolve(data);
    } else if (type === 'error') {
      reject(new Error(data.error || 'Unknown error'));
    } else {
      resolve(data);
    }
    return;
  }

  // Handle other message types (e.g., unsolicited messages)
  console.log('Received unsolicited message:', type);
}

// Send stop/pause command to extension
export function sendStopCommand() {
  if (!isExtensionConnected()) {
    return Promise.reject(new Error('Extension not connected'));
  }

  const message = {
    type: 'stop',
    messageId: generateMessageId(),
  };

  try {
    extensionConnection.send(JSON.stringify(message));
    return Promise.resolve();
  } catch (error) {
    return Promise.reject(error);
  }
}

export function sendPauseCommand() {
  if (!isExtensionConnected()) {
    return Promise.reject(new Error('Extension not connected'));
  }

  const message = {
    type: 'pause',
    messageId: generateMessageId(),
  };

  try {
    extensionConnection.send(JSON.stringify(message));
    return Promise.resolve();
  } catch (error) {
    return Promise.reject(error);
  }
}
