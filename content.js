class PersianRTLConverter {
  constructor() {
    this.isEnabled = false;
    this.hasPreference = false;
    this.globalEnabled = true;
    this.autoDetection = true;
    this.showOverlayWhenOff = false;
    this.processedElements = new WeakSet();
    this.observer = null;
    this.notificationShown = false;
    this.overlayElement = null;
    
    this.init();
  }

  async init() {
    // Get site preference and settings
    const response = await this.getSitePreference();
    this.isEnabled = response.enabled;
    this.hasPreference = response.hasPreference;
    this.globalEnabled = response.globalEnabled;
    this.autoDetection = response.autoDetection;
    this.showOverlayWhenOff = response.showOverlayWhenOff;

    if (this.globalEnabled) {
      this.createOverlay();
      this.startObserving();
      this.processExistingContent();
    }
  }

  getSitePreference() {
    return new Promise((resolve) => {
      chrome.runtime.sendMessage(
        { action: 'getSitePreference' },
        resolve
      );
    });
  }

  setSitePreference(enabled) {
    return new Promise((resolve) => {
      chrome.runtime.sendMessage(
        { action: 'setSitePreference', enabled },
        resolve
      );
    });
  }

  createOverlay() {
    // Only show overlay if RTL is enabled OR if showOverlayWhenOff is true
    if (!this.isEnabled && !this.showOverlayWhenOff) {
      return;
    }

    this.overlayElement = document.createElement('div');
    this.overlayElement.id = 'persian-rtl-overlay';
    this.overlayElement.innerHTML = `
      <div class="persian-rtl-indicator ${this.isEnabled ? 'active' : ''}">
        <span class="indicator-icon">${this.isEnabled ? '🔄' : '⏸️'}</span>
        <span class="indicator-text">RTL ${this.isEnabled ? 'ON' : 'OFF'}</span>
      </div>
    `;
    
    document.body.appendChild(this.overlayElement);
  }

  updateOverlay() {
    // Remove existing overlay
    if (this.overlayElement) {
      this.overlayElement.remove();
      this.overlayElement = null;
    }

    // Create new overlay based on current settings
    this.createOverlay();
  }

  detectPersianText(text) {
    const persianRegex = /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]/;
    const persianChars = (text.match(/[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]/g) || []).length;
    const totalChars = text.replace(/\s/g, '').length;
    
    return persianRegex.test(text) && (persianChars / totalChars) > 0.3;
  }

  processBidirectionalText(element) {
    const text = element.textContent || element.innerText || '';
    
    // Check if element has mixed content (Persian + English)
    const hasPersian = /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]/.test(text);
    const hasLatin = /[A-Za-z]/.test(text);
    
    if (hasPersian && hasLatin) {
      // Mixed content - use proper bidirectional handling
      this.applyBidirectionalFormatting(element);
    } else if (hasPersian) {
      // Pure Persian - simple RTL
      element.classList.add('persian-rtl-text');
    }
  }

  applyBidirectionalFormatting(element) {
    element.classList.add('persian-bidi-text');
    
    const text = element.textContent;
    if (text && !text.includes('\u202B') && !text.includes('\u202A')) {
      const hasStrongPersian = /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]/.test(text);
      
      if (hasStrongPersian) {
        element.style.direction = 'rtl';
        element.style.textAlign = 'right';
        element.style.unicodeBidi = 'embed';
      }
    }
  }

  showNotification() {
    // Check if auto detection is enabled
    if (!this.autoDetection || this.notificationShown || this.hasPreference) {
      return;
    }

    const notification = document.createElement('div');
    notification.id = 'persian-rtl-notification';
    notification.innerHTML = `
      <div class="notification-content">
        <div class="notification-header">
          <span class="notification-icon">🔄</span>
          <span class="notification-title">Persian Text Detected</span>
          <button class="notification-close">&times;</button>
        </div>
        <div class="notification-body">
          <p>Would you like to enable RTL formatting for Persian text on this site?</p>
          <div class="notification-buttons">
            <button class="btn-enable">Enable RTL</button>
            <button class="btn-disable">Keep LTR</button>
            <button class="btn-dismiss">Not Now</button>
          </div>
        </div>
      </div>
    `;

    document.body.appendChild(notification);
    this.notificationShown = true;

    // Add event listeners
    notification.querySelector('.btn-enable').addEventListener('click', () => {
      this.enableRTL();
      this.setSitePreference(true);
      this.hasPreference = true;
      notification.remove();
    });

    notification.querySelector('.btn-disable').addEventListener('click', () => {
      this.disableRTL();
      this.setSitePreference(false);
      this.hasPreference = true;
      notification.remove();
    });

    notification.querySelector('.btn-dismiss').addEventListener('click', () => {
      notification.remove();
    });

    notification.querySelector('.notification-close').addEventListener('click', () => {
      notification.remove();
    });

    // Auto-dismiss after 8 seconds
    setTimeout(() => {
      if (notification.parentNode) {
        notification.remove();
      }
    }, 8000);
  }

  processTextNode(element) {
    if (this.processedElements.has(element)) return;
    
    const text = element.textContent || element.innerText || '';
    if (text.trim() && this.detectPersianText(text)) {
      if (!this.hasPreference && !this.notificationShown) {
        setTimeout(() => this.showNotification(), 500);
      }
      
      if (this.isEnabled) {
        this.processBidirectionalText(element);
        this.processedElements.add(element);
      }
    }
  }

  processExistingContent() {
    const textElements = document.querySelectorAll('p, div, span, h1, h2, h3, h4, h5, h6, li, td, th, label, a, button');
    textElements.forEach(element => {
      if (!element.querySelector('input, select, textarea, img, video, canvas')) {
        this.processTextNode(element);
      }
    });
  }

  startObserving() {
    this.observer = new MutationObserver((mutations) => {
      mutations.forEach((mutation) => {
        if (mutation.type === 'childList') {
          mutation.addedNodes.forEach((node) => {
            if (node.nodeType === Node.ELEMENT_NODE) {
              const textElements = node.querySelectorAll ? 
                node.querySelectorAll('p, div, span, h1, h2, h3, h4, h5, h6, li, td, th, label, a, button') : 
                [];
              
              if (textElements.length === 0 && node.tagName && 
                  ['P', 'DIV', 'SPAN', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'LI', 'TD', 'TH', 'LABEL', 'A', 'BUTTON'].includes(node.tagName)) {
                this.processTextNode(node);
              } else {
                textElements.forEach(element => {
                  if (!element.querySelector('input, select, textarea, img, video, canvas')) {
                    this.processTextNode(element);
                  }
                });
              }
            }
          });
        }
      });
    });

    this.observer.observe(document.body, {
      childList: true,
      subtree: true
    });
  }

  enableRTL() {
    this.isEnabled = true;
    document.body.classList.add('persian-rtl-enabled');
    this.processExistingContent();
    this.updateOverlay();
  }

  disableRTL() {
    this.isEnabled = false;
    document.body.classList.remove('persian-rtl-enabled');
    
    // Remove all RTL classes and inline styles
    const rtlElements = document.querySelectorAll('.persian-rtl-text, .persian-bidi-text');
    rtlElements.forEach(element => {
      element.classList.remove('persian-rtl-text', 'persian-bidi-text');
      element.style.direction = '';
      element.style.textAlign = '';
      element.style.unicodeBidi = '';
      this.processedElements.delete(element);
    });
    this.updateOverlay();
  }

  toggleRTL() {
    if (this.isEnabled) {
      this.disableRTL();
      this.setSitePreference(false);
    } else {
      this.enableRTL();
      this.setSitePreference(true);
    }
    this.hasPreference = true;
  }

  updateSettings(settings) {
    this.autoDetection = settings.autoDetection ?? this.autoDetection;
    this.showOverlayWhenOff = settings.showOverlayWhenOff ?? this.showOverlayWhenOff;
    this.globalEnabled = settings.globalEnabled ?? this.globalEnabled;
    
    // Update overlay visibility
    this.updateOverlay();

    // If global extension is disabled, clean up everything
    if (!this.globalEnabled) {
      this.disableRTL();
      if (this.overlayElement) {
        this.overlayElement.remove();
        this.overlayElement = null;
      }
      if (this.observer) {
        this.observer.disconnect();
        this.observer = null;
      }
    } else if (!this.observer) {
      // Re-initialize if it was disabled
      this.createOverlay();
      this.startObserving();
      this.processExistingContent();
    }
  }
}

// Initialize when DOM is ready
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', () => {
    window.persianRTLConverter = new PersianRTLConverter();
  });
} else {
  window.persianRTLConverter = new PersianRTLConverter();
}

// Listen for messages from popup and background
chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  if (request.action === 'toggle') {
    window.persianRTLConverter.toggleRTL();
    sendResponse({ enabled: window.persianRTLConverter.isEnabled });
  } else if (request.action === 'settingsUpdated') {
    window.persianRTLConverter.updateSettings(request.settings);
    sendResponse({ success: true });
  }
});
// Add this function to your existing content.js
async function toggleRTL() {
  try {
    isRTLEnabled = !isRTLEnabled;
    
    // Update the visual state
    updateRTLState();
    
    // Save the preference
    const response = await new Promise((resolve, reject) => {
      chrome.runtime.sendMessage({
        action: 'setSitePreference',
        enabled: isRTLEnabled,
        url: window.location.href
      }, (response) => {
        if (chrome.runtime.lastError) {
          reject(new Error(chrome.runtime.lastError.message));
        } else {
          resolve(response);
        }
      });
    });

    if (response && response.success) {
      console.log('RTL preference saved:', isRTLEnabled);
      
      // Notify any open popups about the state change
      chrome.runtime.sendMessage({
        action: 'rtlStateChanged',
        domain: window.location.hostname,
        enabled: isRTLEnabled,
        url: window.location.href
      }).catch(error => {
        console.log('Could not notify about RTL state change:', error);
      });
    }

    return { enabled: isRTLEnabled };
  } catch (error) {
    console.error('Error toggling RTL:', error);
    return { error: error.message };
  }
}

// Update your existing message listener to use the new toggleRTL function
chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  console.log('Content script received message:', request);
  
  switch (request.action) {
    case 'toggle':
      toggleRTL().then(sendResponse).catch(error => {
        console.error('Error in toggle action:', error);
        sendResponse({ error: error.message });
      });
      return true; // Keep the message channel open
      
    case 'settingsUpdated':
      handleSettingsUpdate(request.settings);
      sendResponse({ success: true });
      break;
      
    default:
      console.log('Unknown action:', request.action);
      sendResponse({ error: 'Unknown action' });
  }
});

// Update your notification click handler to use the new toggleRTL function
function showNotification() {
  if (!currentSettings.autoDetection || !currentSettings.globalEnabled) {
    return;
  }

  // Remove existing notification
  const existingNotification = document.getElementById('persian-rtl-notification');
  if (existingNotification) {
    existingNotification.remove();
  }

  const notification = document.createElement('div');
  notification.id = 'persian-rtl-notification';
  notification.innerHTML = `
    <div style="background: #1f2937; color: white; padding: 12px 16px; border-radius: 8px; font-family: system-ui; font-size: 14px; box-shadow: 0 4px 12px rgba(0,0,0,0.3); z-index: 10000; position: fixed; top: 20px; right: 20px; max-width: 300px; border: 1px solid #374151;">
      <div style="display: flex; align-items: center; gap: 10px; margin-bottom: 10px;">
        <span style="color: #10b981;">📝</span>
        <span style="font-weight: 500;">Persian text detected!</span>
      </div>
      <div style="color: #d1d5db; margin-bottom: 12px; font-size: 13px;">
        This page contains Persian text. Would you like to enable RTL layout?
      </div>
      <div style="display: flex; gap: 8px;">
        <button id="enable-rtl-btn" style="background: #3b82f6; color: white; border: none; padding: 6px 12px; border-radius: 4px; cursor: pointer; font-size: 12px; font-weight: 500;">
          Enable RTL
        </button>
        <button id="dismiss-notification-btn" style="background: #6b7280; color: white; border: none; padding: 6px 12px; border-radius: 4px; cursor: pointer; font-size: 12px;">
          Dismiss
        </button>
      </div>
    </div>
  `;

  document.body.appendChild(notification);

  // Handle enable RTL button click
  document.getElementById('enable-rtl-btn').addEventListener('click', async () => {
    try {
      await toggleRTL();
      notification.remove();
    } catch (error) {
      console.error('Error enabling RTL from notification:', error);
    }
  });

  // Handle dismiss button click
  document.getElementById('dismiss-notification-btn').addEventListener('click', () => {
    notification.remove();
  });

  // Auto-dismiss after 10 seconds
  setTimeout(() => {
    if (notification.parentNode) {
      notification.remove();
    }
  }, 10000);
}
