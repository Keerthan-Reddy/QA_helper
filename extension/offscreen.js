// Offscreen document script for image processing

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.type === 'processImage') {
    processImage(message.dataUrl, message.maxSize, message.quality)
      .then((base64) => {
        sendResponse({ base64: base64 });
      })
      .catch((error) => {
        sendResponse({ error: error.message });
      });
    return true; // Indicates we will send a response asynchronously
  }
});

function processImage(dataUrl, maxSize, quality) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    
    img.onload = () => {
      // Calculate new dimensions
      let width = img.width;
      let height = img.height;
      const longestSide = Math.max(width, height);

      if (longestSide > maxSize) {
        const scale = maxSize / longestSide;
        width = Math.round(width * scale);
        height = Math.round(height * scale);
      }

      // Create canvas and draw resized image
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      ctx.drawImage(img, 0, 0, width, height);

      // Convert to JPEG and extract base64
      const jpegDataUrl = canvas.toDataURL('image/jpeg', quality);
      // Remove data URL prefix to get base64 string
      const base64 = jpegDataUrl.split(',')[1];
      resolve(base64);
    };

    img.onerror = (error) => {
      reject(new Error('Failed to load image: ' + error));
    };

    img.src = dataUrl;
  });
}
