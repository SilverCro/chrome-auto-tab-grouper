# Smart Tab Groups

A powerful Chrome extension that automatically organizes your tabs into groups based on domain and path depth, keeping your browsing experience clean and organized.

## ✨ Key Features

### 1. Smart Auto-Grouping
Automatically detects open tabs and groups them by domain. Say goodbye to messy tab lists!

### 2. Flexible Grouping Strategy
Configure global grouping depth levels to suit your needs:
- **Domain Only (Depth 0)**: `github.com` (All pages from this domain in one group)
- **1 Level (Depth 1)**: `github.com/user`
- **2 Levels (Depth 2)**: `github.com/user/repo`
- **3 Levels (Depth 3)**: `github.com/user/repo/issues`

### 3. Domain Overrides
Set specific grouping depths for particular websites.
- Example: Set global depth to "Domain Only", but configure `github.com` to use "2 Levels".
- Supports "Use Current Domain" for quick addition.

### 4. Whitelist Mode
When enabled, the extension will **only** group websites configured in "Domain Overrides". All other websites remain untouched.

### 5. Merge Across Windows
Automatically moves tabs to existing groups in other windows to consolidate your browsing.

### 6. Manual Management
- **Regroup Now**: Manually trigger a full regrouping.
- **Ungroup All**: One-click to remove all groups (*Note: "Auto Grouping" must be disabled first*).
- **Search Groups**: Quickly find and focus on specific tab groups.

### 7. Other Features
- **Multi-language Support**: English and Chinese.
- **Side Panel Support**: Works great in the Chrome Side Panel.

## 🚀 Installation

Since this extension is not yet on the Chrome Web Store, install it via "Load unpacked":

1. Download or clone this repository.
2. Open Chrome and navigate to `chrome://extensions/`.
3. Enable **"Developer mode"** in the top right.
4. Click **"Load unpacked"** in the top left.
5. Select the `src` folder of this project.
6. Done!

## 📖 Usage Guide

1. Click the extension icon in the toolbar.
2. **Basic Settings**:
   - Toggle **"Auto Grouping"** to enable/disable the core feature.
   - Select your preferred **"Default Depth"**.
3. **Add Exceptions**:
   - In **"Domain Overrides"**, enter a domain (e.g., `docs.google.com`), select depth, and click `+`.
   - Or click **"📋 Use Current Domain"** while browsing to add quickly.
4. **Clean Up**:
   - To remove all groups, turn off **"Auto Grouping"** first, then click the red **"✕ Ungroup All"** button.

## 🛠️ Development

- `src/background/`: Core logic service worker.
- `src/popup/`: UI code.
- `src/utils/`: Utilities and i18n.

---
*Enjoy an organized browser!*
