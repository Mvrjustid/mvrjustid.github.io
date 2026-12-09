(function () {
  'use strict';

  var publications = document.querySelector('.publications');
  if (!publications) return;
  var buttons = Array.from(publications.querySelectorAll('button[data-venue]'));
  var lists = Array.from(publications.querySelectorAll('ol.bibliography'));
  var activeVenue = null;
  var originalScroll = 0;
  var trigger = null;

  var toolbar = document.createElement('div');
  toolbar.className = 'publication-filter-bar';
  toolbar.hidden = true;
  var status = document.createElement('span');
  status.setAttribute('role', 'status');
  status.setAttribute('aria-live', 'polite');
  var reset = document.createElement('button');
  reset.type = 'button';
  reset.className = 'publication-filter-reset';
  reset.textContent = 'Show all';
  reset.hidden = true;
  toolbar.append(status, reset);
  publications.prepend(toolbar);

  function filter(venue) {
    activeVenue = venue;
    var count = 0;
    lists.forEach(function (list) {
      Array.from(list.children).forEach(function (item) {
        var badge = item.querySelector('button[data-venue]');
        item.hidden = Boolean(venue && (!badge || badge.dataset.venue !== venue));
        if (!item.hidden) count++;
      });
      list.hidden = !Array.from(list.children).some(function (item) { return !item.hidden; });
      var heading = list.previousElementSibling;
      if (heading && heading.matches('h2.year')) heading.hidden = list.hidden;
    });
    buttons.forEach(function (button) {
      button.setAttribute('aria-pressed', String(button.dataset.venue === venue));
    });
    publications.classList.toggle('is-filtered', Boolean(venue));
    status.textContent = venue
      ? venue + ' · ' + count + (count === 1 ? ' publication' : ' publications')
      : '';
    reset.hidden = !venue;
    toolbar.hidden = !venue;
  }

  function restore(returnFocus) {
    if (!activeVenue) return;
    filter(null);
    window.scrollTo(0, originalScroll);
    if (returnFocus && trigger) trigger.focus({ preventScroll: true });
  }

  buttons.forEach(function (button) {
    button.addEventListener('click', function () {
      if (activeVenue === button.dataset.venue) {
        restore(false);
        return;
      }
      if (!activeVenue) originalScroll = window.scrollY;
      trigger = button;
      filter(button.dataset.venue);
      toolbar.scrollIntoView({ block: 'start' });
    });
  });
  reset.addEventListener('click', function () { restore(true); });
  document.addEventListener('keydown', function (event) {
    if (event.key === 'Escape') restore(true);
  });
  document.addEventListener('click', function (event) {
    if (!activeVenue || event.target.closest('a, button, input, select, textarea, label, [role="button"]')) return;
    // Text, thumbnails and abstracts remain readable/copyable; only blank space resets.
    if (event.target.closest('.title, .author, .periodical, .abstract, img, .publication-filter-bar')) return;
    var selection = window.getSelection();
    if (selection && !selection.isCollapsed) return;
    restore(false);
  });
  filter(null);
}());
