// Slatebox fork (package.js): where the page asks the server for dynamic modules and their versions.
// Moved out of client.js (fetchMissing) unchanged, so both requests go to the same origin.
var dynamicImportSettings = Meteor.settings
    && Meteor.settings.public
    && Meteor.settings.public.packages
    && Meteor.settings.public.packages['dynamic-import'] || {};

function inIframe() {
  try {
    return window.self !== window.top;
  } catch (e) {
    return true;
  }
}

exports.absolute = function (path) {
  var useLocationOrigin = dynamicImportSettings.useLocationOrigin;

  var disableLocationOriginIframe = dynamicImportSettings.disableLocationOriginIframe;

  if (useLocationOrigin && typeof location !== "undefined" && location &&
      !(disableLocationOriginIframe && inIframe())) {
    return location.origin.concat(__meteor_runtime_config__.ROOT_URL_PATH_PREFIX || '', path);
  }
  return Meteor.absoluteUrl(path);
};
