// Default settings
const DEFAULT_SETTINGS = {
  globalEnabled: true,
  autoDetection: true,
  showOverlayWhenOff: false
};

chrome.runtime.onInstalled.addListener(() => {
  console.log('Extension installed/updated');
  // Initialize default settings
  chrome.storage.sync.get(['globalEnabled', 'autoDetection', 'showOverlayWhenOff'], (result) => {
    if (chrome.runtime.lastError) {
      console.error('Error getting initial settings:', chrome.runtime.lastError);
      return;
    }
    
    const settings = {
      globalEnabled: result.globalEnabled ?? DEFAULT_SETTINGS.globalEnabled,
      autoDetection: result.autoDetection ?? DEFAULT_SETTINGS.autoDetection,
      showOverlayWhenOff: result.showOverlayWhenOff ?? DEFAULT_SETTINGS.showOverlayWhenOff
    };
    
    chrome.storage.sync.set(settings, () => {
      if (chrome.runtime.lastError) {
        console.error('Error setting initial settings:', chrome.runtime.lastError);
      } else {
        console.log('Initial settings set:', settings);
      }
    });
  });
});

chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  console.log('Background received message:', request);
  
  try {
    switch (request.action) {
      case 'getSitePreference':
        handleGetSitePreference(sender.tab?.url || request.url, sendResponse);
        break;
      case 'setSitePreference':
        handleSetSitePreference(sender.tab?.url || request.url, request.enabled, sendResponse);
        break;
      case 'getSettings':
        handleGetSettings(sendResponse);
        break;
      case 'updateSettings':
        handleUpdateSettings(request.settings, sendResponse);
        break;
      case 'clearAllPreferences':
        handleClearAllPreferences(sendResponse);
        break;
      case 'getAllPreferences':
        handleGetAllPreferences(sendResponse);
        break;
      default:
        console.warn('Unknown action:', request.action);
        sendResponse({ error: 'Unknown action' });
    }
  } catch (error) {
    console.error('Error handling message:', error);
    sendResponse({ error: error.message });
  }
  
  return true; // Keep the message channel open
});

function handleGetSitePreference(url, sendResponse) {
  if (!url) {
    sendResponse({ error: 'No URL provided' });
    return;
  }

  try {
    const domain = new URL(url).hostname;
    console.log('Getting preference for domain:', domain);
    
    chrome.storage.sync.get([domain, 'globalEnabled', 'autoDetection', 'showOverlayWhenOff'], (result) => {
      if (chrome.runtime.lastError) {
        console.error('Error getting site preference:', chrome.runtime.lastError);
        sendResponse({ error: chrome.runtime.lastError.message });
        return;
      }
      
      const hasPreference = result[domain] !== undefined;
      const enabled = hasPreference ? result[domain] : false;
      
      const response = {
        enabled: enabled,
        hasPreference: hasPreference,
        globalEnabled: result.globalEnabled ?? DEFAULT_SETTINGS.globalEnabled,
        autoDetection: result.autoDetection ?? DEFAULT_SETTINGS.autoDetection,
        showOverlayWhenOff: result.showOverlayWhenOff ?? DEFAULT_SETTINGS.showOverlayWhenOff
      };
      
      console.log('Site preference response:', response);
      sendResponse(response);
    });
  } catch (error) {
    console.error('Error parsing URL:', error);
    sendResponse({ error: 'Invalid URL' });
  }
}

function handleSetSitePreference(url, enabled, sendResponse) {
  if (!url) {
    sendResponse({ error: 'No URL provided' });
    return;
  }

  try {
    const domain = new URL(url).hostname;
    console.log('Setting preference for domain:', domain, 'enabled:', enabled);
    
    chrome.storage.sync.set({ [domain]: enabled }, () => {
      if (chrome.runtime.lastError) {
        console.error('Error setting site preference:', chrome.runtime.lastError);
        sendResponse({ error: chrome.runtime.lastError.message });
      } else {
        console.log('Site preference set successfully');
        sendResponse({ success: true });
      }
    });
  } catch (error) {
    console.error('Error parsing URL:', error);
    sendResponse({ error: 'Invalid URL' });
  }
}

function handleGetSettings(sendResponse) {
  chrome.storage.sync.get(['globalEnabled', 'autoDetection', 'showOverlayWhenOff'], (result) => {
    if (chrome.runtime.lastError) {
      console.error('Error getting settings:', chrome.runtime.lastError);
      sendResponse({ error: chrome.runtime.lastError.message });
      return;
    }
    
    const settings = {
      globalEnabled: result.globalEnabled ?? DEFAULT_SETTINGS.globalEnabled,
      autoDetection: result.autoDetection ?? DEFAULT_SETTINGS.autoDetection,
      showOverlayWhenOff: result.showOverlayWhenOff ?? DEFAULT_SETTINGS.showOverlayWhenOff
    };
    
    console.log('Settings retrieved:', settings);
    sendResponse(settings);
  });
}

function handleUpdateSettings(settings, sendResponse) {
  console.log('Updating settings:', settings);
  
  chrome.storage.sync.set(settings, () => {
    if (chrome.runtime.lastError) {
      console.error('Error updating settings:', chrome.runtime.lastError);
      sendResponse({ error: chrome.runtime.lastError.message });
      return;
    }
    
    console.log('Settings updated successfully');
    
    // Notify all tabs about settings change
    chrome.tabs.query({}, (tabs) => {
      tabs.forEach(tab => {
        chrome.tabs.sendMessage(tab.id, {
          action: 'settingsUpdated',
          settings: settings
        }).catch((error) => {
          // Ignore errors for tabs that don't have the content script
          console.log('Could not notify tab', tab.id, ':', error);
        });
      });
    });
    
    sendResponse({ success: true });
  });
}

function handleClearAllPreferences(sendResponse) {
  chrome.storage.sync.get(null, (items) => {
    if (chrome.runtime.lastError) {
      console.error('Error getting all items:', chrome.runtime.lastError);
      sendResponse({ error: chrome.runtime.lastError.message });
      return;
    }
    
    const keysToRemove = [];
    for (const key in items) {
      if (!['globalEnabled', 'autoDetection', 'showOverlayWhenOff'].includes(key)) {
        keysToRemove.push(key);
      }
    }
    
    console.log('Clearing preferences:', keysToRemove);
    
    if (keysToRemove.length > 0) {
      chrome.storage.sync.remove(keysToRemove, () => {
        if (chrome.runtime.lastError) {
          console.error('Error clearing preferences:', chrome.runtime.lastError);
          sendResponse({ error: chrome.runtime.lastError.message });
        } else {
          console.log('Preferences cleared successfully');
          sendResponse({ success: true });
        }
      });
    } else {
      sendResponse({ success: true });
    }
  });
}

function handleGetAllPreferences(sendResponse) {
  chrome.storage.sync.get(null, (items) => {
    if (chrome.runtime.lastError) {
      console.error('Error getting all preferences:', chrome.runtime.lastError);
      sendResponse({ error: chrome.runtime.lastError.message });
      return;
    }
    
    const preferences = {};
    for (const key in items) {
      if (!['globalEnabled', 'autoDetection', 'showOverlayWhenOff'].includes(key)) {
        preferences[key] = items[key];
      }
    }
    
    console.log('All preferences retrieved:', preferences);
    sendResponse({ preferences });
  });
}
chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  console.log('Background received message:', request);
  
  try {
    switch (request.action) {
      case 'getSitePreference':
        handleGetSitePreference(sender.tab?.url || request.url, sendResponse);
        break;
      case 'setSitePreference':
        handleSetSitePreference(sender.tab?.url || request.url, request.enabled, sendResponse);
        break;
      case 'getSettings':
        handleGetSettings(sendResponse);
        break;
      case 'updateSettings':
        handleUpdateSettings(request.settings, sendResponse);
        break;
      case 'clearAllPreferences':
        handleClearAllPreferences(sendResponse);
        break;
      case 'getAllPreferences':
        handleGetAllPreferences(sendResponse);
        break;
      case 'rtlStateChanged':
        // Forward the RTL state change to any listening popups
        handleRTLStateChanged(request, sendResponse);
        break;
      default:
        console.warn('Unknown action:', request.action);
        sendResponse({ error: 'Unknown action' });
    }
  } catch (error) {
    console.error('Error handling message:', error);
    sendResponse({ error: error.message });
  }
  
  return true; // Keep the message channel open
});

function handleRTLStateChanged(request, sendResponse) {
  console.log('RTL state changed:', request);
  
  // Store the latest state for any popups that might open
  chrome.storage.local.set({
    lastRTLStateChange: {
      domain: request.domain,
      enabled: request.enabled,
      timestamp: Date.now()
    }
  }, () => {
    if (chrome.runtime.lastError) {
      console.error('Error storing RTL state change:', chrome.runtime.lastError);
    }
  });
  
  sendResponse({ success: true });
}
