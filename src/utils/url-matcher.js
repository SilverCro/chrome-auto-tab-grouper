/**
 * Extracts a group title from a URL based on the specified path depth.
 * @param {string} urlStr - The full URL.
 * @param {number} depth - The path depth to include (0 = domain only, 1 = domain + 1st segment, etc).
 * @returns {string|null} - The generated group title (e.g. "github.com/user") or null if invalid.
 */
export function getGroupTitle(urlStr, depth = 0) {
  try {
    const url = new URL(urlStr);
    
    // Ignore non-http protocols
    if (!['http:', 'https:'].includes(url.protocol)) {
      return null;
    }

    const hostname = url.hostname;
    
    if (depth <= 0) {
      return hostname;
    }

    // Split pathname, ignore empty strings from leading/trailing slashes
    // pathname "/a/b/c" -> ["", "a", "b", "c"] -> filter -> ["a", "b", "c"]
    const pathSegments = url.pathname.split('/').filter(s => s.length > 0);
    
    // Slice the needed segments
    const neededSegments = pathSegments.slice(0, depth);
    
    if (neededSegments.length === 0) {
      return hostname;
    }

    // Reverse segments and append hostname at the end for better readability
    // e.g. github.com/a/b -> b/a/github.com
    const reversedSegments = [...neededSegments].reverse();
    return `${reversedSegments.join('/')}/${hostname}`;
  } catch (e) {
    console.error('Invalid URL for grouping:', urlStr);
    return null;
  }
}

/**
 * Determines the target group name for a tab based on configuration.
 * @param {string} url - Tab URL
 * @param {Object} config - { defaultPathDepth: number, domainConfigs: Object }
 * @returns {string|null}
 */
export function determineGroup(url, config) {
  try {
    const urlObj = new URL(url);
    const hostname = urlObj.hostname;
    
    // Check if there is a specific config for this domain
    // We check exact match first. Ideally we could do suffix match but exact is safer for now.
    let depth = config.defaultPathDepth || 0;
    
    if (config.domainConfigs && config.domainConfigs.hasOwnProperty(hostname)) {
      depth = config.domainConfigs[hostname];
    }
    
    return getGroupTitle(url, depth);
  } catch (e) {
    return null;
  }
}
