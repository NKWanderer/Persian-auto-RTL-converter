document.addEventListener('DOMContentLoaded', async () => {
  console.log('Popup loaded');

  // Get DOM elements
  const globalToggle = document.getElementById('globalToggle');
  const autoDetectionToggle = document.getElementById('autoDetectionToggle');
  const overlayToggle = document.getElementById('overlayToggle');
  const currentDomain = document.getElementById('currentDomain');
  const siteStatus = document.getElementById('siteStatus');
  const toggleSiteBtn = document.getElementById('toggleSite');
  const clearPreferencesBtn = document.getElementById('clearPreferences');
  const preferencesList = document.getElementById('preferencesList');
  const preferencesCount = document.getElementById('preferencesCount');

  let currentSettings = {
    globalEnabled: true,
    autoDetection: true,
    showOverlayWhenOff: false
  };
  let currentSiteEnabled = false;
  let currentTab = null;

  try {
    // Get current tab first
    const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
    currentTab = tabs[0];
    console.log('Current tab:', currentTab);

    // Load initial data
    await loadSettings();
    await loadCurrentSiteInfo();
    await loadPreferences();
    
    // Check for recent RTL state changes
    await checkForRecentStateChange();
    
    // Set up periodic refresh to catch any state changes
    setInterval(async () => {
      await checkForRecentStateChange();
    }, 1000);
    
  } catch (error) {
    console.error('Error during initialization:', error);
    showError('Failed to initialize popup');
  }

  // Add this new function to check for recent RTL state changes
  async function checkForRecentStateChange() {
    if (!currentTab) return;
    
    try {
      const domain = new URL(currentTab.url).hostname;
      
      const result = await new Promise((resolve) => {
        chrome.storage.local.get(['lastRTLStateChange'], (result) => {
          resolve(result);
        });
      });
      
      const lastChange = result.lastRTLStateChange;
      if (lastChange && 
          lastChange.domain === domain && 
          Date.now() - lastChange.timestamp < 5000) { // Within last 5 seconds
        
        if (currentSiteEnabled !== lastChange.enabled) {
          console.log('Detected RTL state change, refreshing popup');
          currentSiteEnabled = lastChange.enabled;
          updateSiteDisplay();
          await loadPreferences();
        }
      }
    } catch (error) {
      console.log('Error checking for state changes:', error);
    }
  }

  // Event listeners for settings toggles
  globalToggle.addEventListener('click', async () => {
    try {
      currentSettings.globalEnabled = !currentSettings.globalEnabled;
      await updateSettings();
    } catch (error) {
      console.error('Error toggling global setting:', error);
      showError('Failed to update global setting');
    }
  });

  autoDetectionToggle.addEventListener('click', async () => {
    try {
      currentSettings.autoDetection = !currentSettings.autoDetection;
      await updateSettings();
    } catch (error) {
      console.error('Error toggling auto detection:', error);
      showError('Failed to update auto detection');
    }
  });

  overlayToggle.addEventListener('click', async () => {
    try {
      currentSettings.showOverlayWhenOff = !currentSettings.showOverlayWhenOff;
      await updateSettings();
    } catch (error) {
      console.error('Error toggling overlay setting:', error);
      showError('Failed to update overlay setting');
    }
  });

  // Event listener for site toggle
  toggleSiteBtn.addEventListener('click', async () => {
    try {
      if (!currentTab) {
        throw new Error('No active tab found');
      }

      console.log('Toggling RTL for tab:', currentTab.id);
      
      // Send message to content script
      const response = await new Promise((resolve, reject) => {
        chrome.tabs.sendMessage(currentTab.id, { action: 'toggle' }, (response) => {
          if (chrome.runtime.lastError) {
            reject(new Error(chrome.runtime.lastError.message));
          } else {
            resolve(response);
          }
        });
      });

      if (response && !response.error) {
        currentSiteEnabled = response.enabled;
        updateSiteDisplay();
        await loadPreferences();
      } else {
        throw new Error(response?.error || 'No response from content script');
      }
    } catch (error) {
      console.error('Error toggling site RTL:', error);
      showError('Failed to toggle RTL. Please refresh the page and try again.');
    }
  });

  // Event listener for clear preferences
  clearPreferencesBtn.addEventListener('click', async () => {
    try {
      if (confirm('Are you sure you want to clear all site preferences?')) {
        const response = await new Promise((resolve, reject) => {
          chrome.runtime.sendMessage({ action: 'clearAllPreferences' }, (response) => {
            if (chrome.runtime.lastError) {
              reject(new Error(chrome.runtime.lastError.message));
            } else {
              resolve(response);
            }
          });
        });

        if (response && response.success) {
          await loadPreferences();
          await loadCurrentSiteInfo();
        }
      }
    } catch (error) {
      console.error('Error clearing preferences:', error);
      showError('Failed to clear preferences');
    }
  });

  async function loadSettings() {
    return new Promise((resolve, reject) => {
      chrome.runtime.sendMessage({ action: 'getSettings' }, (settings) => {
        if (chrome.runtime.lastError) {
          reject(new Error(chrome.runtime.lastError.message));
        } else if (settings) {
          currentSettings = { ...currentSettings, ...settings };
          updateSettingsDisplay();
          console.log('Settings loaded:', currentSettings);
          resolve();
        } else {
          reject(new Error('No settings received'));
        }
      });
    });
  }

  function updateSettingsDisplay() {
    // Update toggle states
    globalToggle.classList.toggle('active', currentSettings.globalEnabled);
    autoDetectionToggle.classList.toggle('active', currentSettings.autoDetection);
    overlayToggle.classList.toggle('active', currentSettings.showOverlayWhenOff);

    // Disable other toggles if global is disabled
    if (!currentSettings.globalEnabled) {
      autoDetectionToggle.style.opacity = '0.5';
      overlayToggle.style.opacity = '0.5';
      toggleSiteBtn.disabled = true;
      toggleSiteBtn.style.opacity = '0.5';
    } else {
      autoDetectionToggle.style.opacity = '1';
      overlayToggle.style.opacity = '1';
      toggleSiteBtn.disabled = false;
      toggleSiteBtn.style.opacity = '1';
    }
  }

  async function updateSettings() {
    return new Promise((resolve, reject) => {
      chrome.runtime.sendMessage({
        action: 'updateSettings',
        settings: currentSettings
      }, (response) => {
        if (chrome.runtime.lastError) {
          reject(new Error(chrome.runtime.lastError.message));
        } else {
          updateSettingsDisplay();
          console.log('Settings updated:', currentSettings);
          resolve(response);
        }
      });
    });
  }

  async function loadCurrentSiteInfo() {
    try {
      if (!currentTab) {
        throw new Error('No current tab available');
      }

      const url = new URL(currentTab.url);
      const domain = url.hostname;
      currentDomain.textContent = domain;

      const response = await new Promise((resolve, reject) => {
        chrome.runtime.sendMessage({ 
          action: 'getSitePreference',
          url: currentTab.url 
        }, (response) => {
          if (chrome.runtime.lastError) {
            reject(new Error(chrome.runtime.lastError.message));
          } else {
            resolve(response);
          }
        });
      });

      if (response) {
        currentSiteEnabled = response.enabled;
        updateSiteDisplay();
        console.log('Site info loaded:', { domain, enabled: currentSiteEnabled });
      }
    } catch (error) {
      console.error('Error loading site info:', error);
      currentDomain.textContent = 'Error loading domain';
      siteStatus.textContent = 'Error';
      siteStatus.className = 'status-badge status-disabled';
    }
  }

  function updateSiteDisplay() {
    if (currentSiteEnabled) {
      siteStatus.textContent = 'Enabled';
      siteStatus.className = 'status-badge status-enabled';
      toggleSiteBtn.textContent = 'Disable RTL for This Site';
    } else {
      siteStatus.textContent = 'Disabled';
      siteStatus.className = 'status-badge status-disabled';
      toggleSiteBtn.textContent = 'Enable RTL for This Site';
    }
  }

  async function loadPreferences() {
    try {
      const response = await new Promise((resolve, reject) => {
        chrome.runtime.sendMessage({ action: 'getAllPreferences' }, (response) => {
          if (chrome.runtime.lastError) {
            reject(new Error(chrome.runtime.lastError.message));
          } else {
            resolve(response);
          }
        });
      });

      const preferences = response ? response.preferences || {} : {};
      const count = Object.keys(preferences).length;
      
      preferencesCount.textContent = count;
      
      if (count === 0) {
        preferencesList.innerHTML = '<div class="empty-state">No site preferences saved</div>';
        clearPreferencesBtn.disabled = true;
        clearPreferencesBtn.style.opacity = '0.5';
      } else {
        preferencesList.innerHTML = '';
        clearPreferencesBtn.disabled = false;
        clearPreferencesBtn.style.opacity = '1';
        
        Object.entries(preferences).forEach(([domain, enabled]) => {
          const item = document.createElement('div');
          item.className = 'preference-item';
          item.innerHTML = `
            <span class="preference-domain">${domain}</span>
            <span class="status-badge preference-status ${enabled ? 'status-enabled' : 'status-disabled'}">
              ${enabled ? 'RTL' : 'LTR'}
            </span>
          `;
          preferencesList.appendChild(item);
        });
      }

      console.log('Preferences loaded:', preferences);
    } catch (error) {
      console.error('Error loading preferences:', error);
      preferencesList.innerHTML = '<div class="empty-state">Error loading preferences</div>';
    }
  }

  function showError(message) {
    // Create a simple error display
    const errorDiv = document.createElement('div');
    errorDiv.style.cssText = `
      position: fixed;
      top: 10px;
      left: 10px;
      right: 10px;
      background: #fef2f2;
      color: #991b1b;
      padding: 10px;
      border-radius: 4px;
      font-size: 12px;
      border: 1px solid #fecaca;
      z-index: 1000;
    `;
    errorDiv.textContent = message;
    document.body.appendChild(errorDiv);
    
    setTimeout(() => {
      if (errorDiv.parentNode) {
        errorDiv.remove();
      }
    }, 3000);
  }
});
