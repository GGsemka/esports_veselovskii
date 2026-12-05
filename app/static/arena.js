(() => {
  const root = document.documentElement;
  const themeToggle = document.querySelector('[data-theme-toggle]');
  const refreshThemeState = () => {
    const light = root.dataset.theme === 'light';
    themeToggle?.setAttribute('aria-pressed', String(light));
  };

  refreshThemeState();
  themeToggle?.addEventListener('click', () => {
    root.dataset.theme = root.dataset.theme === 'light' ? 'dark' : 'light';
    refreshThemeState();
    try {
      localStorage.setItem('arena-theme', root.dataset.theme);
    } catch {}
  });

  const header = document.querySelector('.site-header');
  const sections = header.querySelector('.sections-menu');
  const sectionsButton = sections?.querySelector('summary');
  const sectionsPanel = sections?.querySelector('.sections-panel');

  const placeSections = () => {
    if (!sections?.open) return;
    sectionsPanel.style.removeProperty('--sections-shift');
    const bounds = sectionsPanel.getBoundingClientRect();
    const margin = 12;
    const right = root.clientWidth - margin;
    const shift = Math.max(margin - bounds.left, 0) - Math.max(bounds.right - right, 0);
    sectionsPanel.style.setProperty('--sections-shift', `${shift}px`);
  };

  const syncHeaderHeight = () => {
    root.style.setProperty('--site-header-height', `${header.offsetHeight}px`);
    placeSections();
  };

  syncHeaderHeight();
  new ResizeObserver(syncHeaderHeight).observe(header);
  window.addEventListener('resize', placeSections);
  if (sections) {
    sections.addEventListener('toggle', placeSections);
    document.addEventListener('pointerdown', event => {
      if (sections.open && !sections.contains(event.target)) sections.open = false;
    });
    document.addEventListener('keydown', event => {
      if (event.key !== 'Escape' || !sections.open) return;
      event.preventDefault();
      sections.open = false;
      sectionsButton.focus({ preventScroll: true });
    });
  }

  const filters = document.querySelector('[data-catalog-filters]');
  if (filters) {
    let searchDelay;
    let pending;
    let failed;
    let displayedQuery = window.location.search;
    let displayedValues = new FormData(filters);
    const results = document.querySelector('#catalog-results');
    const count = document.querySelector('.catalog-count');
    const feedback = document.querySelector('[data-catalog-status]');
    const retry = document.querySelector('[data-catalog-retry]');

    const setFeedback = (message = '', busy = false) => {
      feedback.textContent = message;
      results.setAttribute('aria-busy', String(busy));
      results.inert = busy;
      retry.hidden = !failed;
    };

    const restoreFilters = () => {
      for (const [name, value] of displayedValues) filters.elements.namedItem(name).value = value;
    };

    const cancelUpdate = () => {
      clearTimeout(searchDelay);
      pending?.abort();
      pending = undefined;
      failed = undefined;
    };

    const refreshCatalog = async (url, fromHistory = false) => {
      const request = new AbortController();
      pending = request;
      setFeedback('Обновляем список…', true);
      try {
        const response = await fetch(url, { signal: request.signal });
        if (!response.ok) throw new Error('Catalog request failed');
        const documentUpdate = new DOMParser().parseFromString(await response.text(), 'text/html');
        const nextResults = documentUpdate.querySelector('#catalog-results');
        const nextFilters = documentUpdate.querySelector('[data-catalog-filters]');
        if (!nextResults || !nextFilters) throw new Error('Catalog results are missing');
        if (request.signal.aborted) return;

        results.replaceChildren(...nextResults.childNodes);
        if (count) count.textContent = documentUpdate.querySelector('.catalog-count')?.textContent ?? '';
        displayedValues = new FormData(nextFilters);
        if (fromHistory) {
          restoreFilters();
        } else if (url.href !== window.location.href) {
          history.pushState(null, '', url);
        }
        displayedQuery = url.search;
        setFeedback();
      } catch {
        if (request.signal.aborted) return;
        failed = { url, fromHistory };
        setFeedback('Не удалось обновить список. Показаны предыдущие результаты.');
      } finally {
        if (pending === request) pending = undefined;
      }
    };

    const queueFilters = delay => {
      cancelUpdate();
      setFeedback('Обновляем список…', true);
      searchDelay = setTimeout(() => {
        const url = new URL(filters.action);
        url.search = new URLSearchParams(new FormData(filters));
        url.hash = window.location.hash;
        refreshCatalog(url);
      }, delay);
    };

    filters.addEventListener('submit', event => {
      event.preventDefault();
      queueFilters(0);
    });
    filters.addEventListener('change', event => {
      if (event.target.matches('select')) queueFilters(0);
    });
    filters.addEventListener('input', event => {
      if (event.target.matches('input[type="search"]') && !event.isComposing) queueFilters(250);
    });
    retry.addEventListener('click', () => {
      const { url, fromHistory } = failed;
      cancelUpdate();
      refreshCatalog(url, fromHistory);
      (filters.querySelector('input[type="search"]') || filters.querySelector('select')).focus();
    });
    window.addEventListener('popstate', () => {
      cancelUpdate();
      if (displayedQuery === window.location.search) {
        restoreFilters();
        setFeedback();
        return;
      }
      refreshCatalog(new URL(window.location.href), true);
    });
  }

  document.querySelector('[data-form-error], .fields [aria-invalid="true"]')?.focus();

  const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
  for (const poster of document.querySelectorAll('[data-preview-video]')) {
    const card = poster.closest('.game-feature');
    let preview;

    const stopPreview = () => {
      if (!preview) return;
      const video = preview;
      preview = undefined;
      video.pause();
      video.removeAttribute('src');
      video.replaceChildren();
      video.load();
      video.remove();
    };

    card.addEventListener('pointerenter', event => {
      if (event.pointerType !== 'mouse' || motion.matches || preview) return;
      const video = document.createElement('video');
      video.className = 'game-poster-preview';
      video.hidden = true;
      video.muted = true;
      video.defaultMuted = true;
      video.loop = true;
      video.playsInline = true;
      video.setAttribute('aria-hidden', 'true');
      video.addEventListener('playing', () => { video.hidden = false; }, { once: true });
      const showPoster = () => {
        if (preview === video) stopPreview();
      };
      video.addEventListener('error', showPoster, { once: true });
      preview = video;
      if (poster.dataset.previewFallback) {
        const original = document.createElement('source');
        original.src = poster.dataset.previewVideo;
        original.type = 'video/mp4; codecs="hvc1"';
        const fallback = document.createElement('source');
        fallback.src = poster.dataset.previewFallback;
        fallback.type = 'video/mp4';
        fallback.addEventListener('error', showPoster, { once: true });
        video.append(original, fallback);
      } else {
        video.src = poster.dataset.previewVideo;
      }
      poster.append(video);
      video.play().catch(showPoster);
    });

    card.addEventListener('pointerleave', stopPreview);
    motion.addEventListener('change', stopPreview);
  }

  for (const form of document.querySelectorAll('[data-confirm]')) {
    form.addEventListener('submit', event => {
      if (!window.confirm(form.dataset.confirm)) event.preventDefault();
    });
  }

  const validate = (form, target, error) => {
    const update = () => target.setCustomValidity(error());
    form.addEventListener('input', update);
    form.addEventListener('change', update);
    update();
  };

  for (const form of document.querySelectorAll('[data-password-match]')) {
    const password = form.elements.namedItem('password');
    const confirm = form.elements.namedItem('confirm');
    validate(form, confirm, () => password.value === confirm.value ? '' : 'Пароли должны совпадать.');
  }

  for (const form of document.querySelectorAll('[data-date-range]')) {
    const start = form.elements.namedItem('start_date');
    const end = form.elements.namedItem('end_date');
    validate(form, end, () => start.value && end.value && start.value >= end.value
      ? 'Окончание должно быть позже начала.' : '');
  }

  for (const form of document.querySelectorAll('[data-game-format]')) {
    const game = form.elements.namedItem('game_id');
    const registrationType = form.elements.namedItem('registration_type');
    const selectedFormat = () => game.selectedOptions[0]?.dataset.format;
    game.addEventListener('change', () => {
      if (selectedFormat()) registrationType.value = selectedFormat();
    });
    validate(form, registrationType, () => selectedFormat() && registrationType.value !== selectedFormat()
      ? 'Вид участия должен соответствовать дисциплине.' : '');
  }

  for (const form of document.querySelectorAll('[data-no-tie]')) {
    const a = form.elements.namedItem('score1');
    const b = form.elements.namedItem('score2');
    validate(form, b, () => a.value && b.value && Number(a.value) === Number(b.value)
      ? 'В матче на выбывание укажите победившую сторону.' : '');
  }

  for (const form of document.querySelectorAll('[data-team-sizes]')) {
    const format = form.elements.namedItem('format');
    const min = form.elements.namedItem('team_size_min');
    const max = form.elements.namedItem('team_size_max');
    validate(form, max, () => {
      if (!min.value || !max.value) return '';
      if (format.value === 'solo' && (Number(min.value) !== 1 || Number(max.value) !== 1)) {
        return 'Для одиночного формата оба значения должны быть равны 1.';
      }
      return Number(min.value) > Number(max.value) ? 'Максимум должен быть не меньше минимума.' : '';
    });
  }

  for (const input of document.querySelectorAll('[data-image-file]')) {
    input.addEventListener('change', () => {
      const file = input.files[0];
      let error = '';
      if (file && !/\.(jpe?g|png|webp)$/i.test(file.name)) error = 'Выберите JPG, PNG или WebP.';
      if (file && file.size > 1024 * 1024) error = 'Размер файла не должен превышать 1 МБ.';
      input.setCustomValidity(error);
    });
  }

  for (const button of document.querySelectorAll('[data-password-toggle]')) {
    const field = document.getElementById(button.getAttribute('aria-controls'));
    const show = button.getAttribute('aria-label');
    button.hidden = false;
    button.addEventListener('click', () => {
      const shown = field.type === 'password';
      field.type = shown ? 'text' : 'password';
      button.setAttribute('aria-pressed', String(shown));
      button.setAttribute('aria-label', shown ? show.replace('Показать', 'Скрыть') : show);
    });
  }

  for (const band of document.querySelectorAll('[data-logo-band]')) {
    const button = band.querySelector('[data-logo-pause]');
    button.hidden = false;
    band.dataset.paused = 'false';
    button.addEventListener('click', () => {
      const paused = band.dataset.paused !== 'true';
      band.dataset.paused = String(paused);
      const label = paused ? 'Возобновить движение логотипов' : 'Приостановить движение логотипов';
      button.setAttribute('aria-label', label);
      button.title = label;
    });
  }

  for (const input of document.querySelectorAll('.file-control input[type=file]')) {
    const control = input.closest('.file-control');
    const filename = control.querySelector('[data-file-name]');
    const refresh = () => { filename.textContent = input.files[0]?.name || 'Файл не выбран'; };
    control.dataset.fileEnhanced = '';
    input.addEventListener('change', refresh);
    refresh();
  }

  for (const group of document.querySelectorAll('[data-entity-preview]')) {
    const form = group.querySelector('form');
    const name = form.elements.namedItem('title') || form.elements.namedItem('name');
    const discipline = form.elements.namedItem('game_id');
    const start = form.elements.namedItem('start_date');
    const end = form.elements.namedItem('end_date');
    const file = form.querySelector('input[type=file]');
    const title = group.querySelector('[data-preview-title]');
    const game = group.querySelector('[data-preview-game]');
    const size = group.querySelector('[data-preview-size]');
    const dates = group.querySelector('[data-preview-dates]');
    const picture = group.querySelector('[data-preview-image]');
    const placeholder = group.querySelector('[data-preview-placeholder]');
    const savedPicture = picture.getAttribute('src');
    const titlePlaceholder = start ? 'Название турнира' : 'Название команды';
    let previewUrl;

    const refresh = () => {
      const option = discipline.selectedOptions[0];
      title.textContent = name.value.trim() || titlePlaceholder;
      game.textContent = option.value ? (option.dataset.previewGameName || option.textContent) : 'Дисциплина';
      if (size) {
        size.textContent = option.dataset.previewSize || '';
        size.hidden = !option.dataset.previewSize;
      }
      if (dates) {
        const period = [start.value, end.value].filter(Boolean).map(value => value.split('-').reverse().join('.'));
        dates.textContent = period.join(' – ') || 'Даты турнира';
      }
    };
    form.addEventListener('input', refresh);
    form.addEventListener('change', refresh);
    refresh();

    file.addEventListener('change', () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
      const upload = file.files[0];
      previewUrl = upload && file.validity.valid ? URL.createObjectURL(upload) : null;
      const src = previewUrl || savedPicture;
      if (src) picture.src = src;
      else picture.removeAttribute('src');
      picture.hidden = !src;
      placeholder.hidden = Boolean(src);
    });
  }

  for (const list of document.querySelectorAll('.directory-list')) {
    const current = list.querySelector('[aria-current]');
    if (!current) continue;
    const viewport = list.getBoundingClientRect();
    const item = current.getBoundingClientRect();
    if (item.bottom > viewport.bottom) list.scrollTop += item.bottom - viewport.bottom + 10;
  }

  for (const button of document.querySelectorAll('[data-disclose]')) {
    const details = document.getElementById(button.getAttribute('aria-controls'));
    details.querySelector('summary').hidden = true;
    details.hidden = true;
    button.hidden = false;
    button.addEventListener('click', () => {
      const open = details.hidden;
      details.hidden = !open;
      details.open = open;
      button.setAttribute('aria-expanded', String(open));
      if (open) details.querySelector('textarea').focus();
    });
  }

  const tree = document.querySelector('[data-bracket-tree]');
  if (tree && typeof ResizeObserver !== 'undefined') {
    const wires = tree.querySelector('.bracket-wires');
    const branches = [...tree.querySelectorAll('[data-next-match]')];
    const redraw = () => {
      const origin = tree.getBoundingClientRect();
      const paths = document.createDocumentFragment();
      for (const branch of branches) {
        const next = document.getElementById('match-' + branch.dataset.nextMatch);
        if (!next) continue;
        const from = branch.getBoundingClientRect();
        const to = next.getBoundingClientRect();
        const x1 = from.right - origin.left;
        const x2 = to.left - origin.left;
        const y1 = from.top + from.height / 2 - origin.top;
        const y2 = to.top + to.height / 2 - origin.top;
        const midpoint = (x1 + x2) / 2;
        const wire = document.createElementNS('http://www.w3.org/2000/svg', 'path');
        wire.setAttribute('d', `M ${x1} ${y1} H ${midpoint} V ${y2} H ${x2}`);
        paths.append(wire);
      }
      wires.replaceChildren(paths);
    };
    const observer = new ResizeObserver(redraw);
    observer.observe(tree);
    for (const match of tree.querySelectorAll('.match-tile')) observer.observe(match);
  }

  const feed = document.querySelector('[data-chat-feed]');
  if (!feed) return;

  const viewerId = Number(feed.dataset.viewerId);
  let day = feed.dataset.chatDay;
  let after = Number(feed.dataset.chatAfter);
  let pending = false;
  feed.scrollTop = feed.scrollHeight;

  const messageElement = message => {
    const item = document.createElement('article');
    item.className = `chat-message ${Number(message.sender_id) === viewerId ? 'chat--right' : 'chat--left'}`;

    const byline = document.createElement('div');
    byline.className = 'chat-byline';
    const author = document.createElement('strong');
    author.textContent = message.nickname;
    const date = document.createElement('time');
    date.textContent = message.created_at.split(' ')[1];
    byline.append(author, date);

    const content = document.createElement('p');
    content.textContent = message.text;
    item.append(byline, content);
    return item;
  };

  const poll = async () => {
    if (pending || document.hidden) return;
    pending = true;
    try {
      const url = new URL(feed.dataset.chatFeed, window.location.href);
      url.searchParams.set('after', String(after));
      const response = await fetch(url, { headers: { Accept: 'application/json' }, cache: 'no-store' });
      if (!response.ok || response.redirected) return;
      const data = await response.json();
      if (!Array.isArray(data.messages) || !data.messages.length) return;

      const atBottom = feed.scrollHeight - feed.scrollTop - feed.clientHeight < 60;
      const fragment = document.createDocumentFragment();
      for (const message of data.messages) {
        const id = Number(message.id);
        if (id <= after) continue;
        const messageDay = message.created_at.split(' ')[0];
        if (messageDay !== day) {
          const label = document.createElement('p');
          label.className = 'chat-day';
          label.textContent = messageDay;
          fragment.append(label);
          day = messageDay;
        }
        fragment.append(messageElement(message));
        after = id;
      }
      feed.querySelector('.chat-empty')?.remove();
      feed.append(fragment);
      if (atBottom) feed.scrollTop = feed.scrollHeight;
    } catch {
      // A later poll can resume from the last message rendered.
    } finally {
      pending = false;
    }
  };

  window.setInterval(poll, 8000);
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) poll();
  });
})();
