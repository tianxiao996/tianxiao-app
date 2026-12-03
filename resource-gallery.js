(function () {
  'use strict';

  let imageAttempt = 0;

  function reloadResourceImage(img) {
    const source = img.getAttribute('src');
    if (!source) return;
    img.loading = 'eager';
    let url;
    try { url = new URL(source, document.baseURI); } catch (_) {}
    const pollImage = url?.origin === 'https://api.tian-xiao.com' && url.pathname === '/api/polls/image';
    const canRetry = url && url.protocol === 'https:' &&
      (pollImage || (!url.search && (url.origin === location.origin || url.hostname === 'img.tian-xiao.com'))) && !url.href.includes(',') && (!img.hasAttribute('srcset') || img.dataset.retryVariant === '1');
    if (canRetry) {
      url.searchParams.set('_img_retry', Date.now() + '-' + (++imageAttempt));
      img.dataset.retryVariant = '1';
      img.srcset = url.href;
    } else {
      img.src = source;
    }
  }

  function watchResourceImage(img, render) {
    function settle() {
      if (img.complete && img.getAttribute('src') && img.parentElement) render(img.naturalWidth > 0);
    }
    img.addEventListener('load', settle);
    img.addEventListener('error', settle);
    if (img.complete) Promise.resolve().then(settle);
  }

  function bindImgEvents(img) {
    let button;
    watchResourceImage(img, ok => {
      const wrap = img.parentElement;
      const skeleton = wrap.querySelector('.img-skeleton');
      if (skeleton) skeleton.style.display = 'none';
      img.style.opacity = ok ? '1' : '0';
      img.style.visibility = ok ? '' : 'hidden';
      if (ok) {
        button?.remove();
        button = null;
        return;
      }
      if (!button) {
        button = document.createElement('button');
        button.type = 'button';
        button.className = 'resource-image-retry';
        button.addEventListener('click', event => {
          event.preventDefault();
          event.stopPropagation();
          if (button.disabled) return;
          button.disabled = true;
          button.textContent = '加载中…';
          reloadResourceImage(img);
        });
        wrap.append(button);
      }
      button.disabled = false;
      button.textContent = '重新加载';
      button.setAttribute('aria-label', '图片加载失败，重新加载');
    });
  }

  function imgSkeletonFrag() {
    const skeleton = document.createElement('div');
    skeleton.className = 'img-skeleton';
    skeleton.innerHTML = '<div class="img-spinner"></div><div class="img-loader-text">正在用力加载</div>';
    return skeleton;
  }

  function showPreviewImage(previous, src, alt) {
    const image = document.createElement('img');
    image.id = previous.id;
    image.alt = alt;
    previous.parentElement.querySelector('.resource-image-retry')?.remove();
    previous.replaceWith(image);
    bindImgEvents(image);
    image.src = src;
  }

  function revealThumb(thumbs, current) {
    const item = current.getBoundingClientRect(), strip = thumbs.getBoundingClientRect();
    if (item.left < strip.left) thumbs.scrollLeft += item.left - strip.left;
    else if (item.right > strip.right) thumbs.scrollLeft += item.right - strip.right;
  }

  const thumbLayouts = new WeakMap();
  window.addEventListener('resize', () => {
    for (const nav of document.querySelectorAll('.detail-thumb-nav')) thumbLayouts.get(nav)?.();
  });

  function makeThumbNav(thumbs) {
    const nav = document.createElement('div');
    nav.className = 'detail-thumb-nav';

    function pageButton(direction) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = direction < 0 ? 'detail-thumb-prev' : 'detail-thumb-next';
      const label = direction < 0 ? '上一组缩略图' : '下一组缩略图';
      button.setAttribute('aria-label', label);
      button.title = label;
      button.hidden = true;
      button.addEventListener('click', () => {
        const step = thumbs.children[1].offsetLeft - thumbs.children[0].offsetLeft;
        if (step <= 0) return;
        const count = Math.max(1, Math.floor((thumbs.clientWidth + 1) / step));
        thumbs.scrollLeft += direction * count * step;
        edges();
      });
      return button;
    }

    const prev = pageButton(-1), next = pageButton(1);
    nav.append(prev, thumbs, next);
    function edges() {
      prev.disabled = thumbs.scrollLeft <= 1;
      next.disabled = thumbs.scrollLeft + thumbs.clientWidth >= thumbs.scrollWidth - 1;
    }
    function layout() {
      if (!nav.isConnected || !nav.clientWidth) return;
      const items = thumbs.children;
      const span = items[items.length - 1].getBoundingClientRect().right - items[0].getBoundingClientRect().left;
      const style = getComputedStyle(nav);
      const available = nav.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
      prev.hidden = next.hidden = span <= available + 0.5;
      const current = thumbs.querySelector('[aria-pressed="true"]');
      if (current) revealThumb(thumbs, current);
      edges();
    }
    thumbs.addEventListener('scroll', edges, { passive: true });
    thumbLayouts.set(nav, layout);
    requestAnimationFrame(layout);
    return nav;
  }

  function listenForSwipe(element, move) {
    let start;
    element.addEventListener('touchstart', event => {
      start = event.touches.length === 1 ? event.touches[0] : null;
    }, { passive: true });
    element.addEventListener('touchcancel', () => { start = null; }, { passive: true });
    element.addEventListener('touchend', event => {
      if (!start) return;
      const touch = event.changedTouches[0], dx = touch.clientX - start.clientX, dy = touch.clientY - start.clientY;
      start = null;
      if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy)) move(dx < 0 ? 1 : -1);
    }, { passive: true });
  }

  function arrow(direction, activate) {
    const zone = document.createElement('button');
    zone.type = 'button';
    zone.className = 'detail-gallery-zone';
    zone.setAttribute('aria-label', direction < 0 ? '上一张图片' : '下一张图片');
    const svgNS = 'http://www.w3.org/2000/svg';
    const icon = document.createElementNS(svgNS, 'svg');
    icon.setAttribute('viewBox', '0 0 24 24');
    icon.setAttribute('aria-hidden', 'true');
    for (const [stroke, width] of [['rgba(0,0,0,.65)', 4], ['#fff', 2]]) {
      const path = document.createElementNS(svgNS, 'path');
      path.setAttribute('d', direction < 0 ? 'M15 5L8 12L15 19' : 'M9 5L16 12L9 19');
      path.setAttribute('fill', 'none');
      path.setAttribute('stroke', stroke);
      path.setAttribute('stroke-width', String(width));
      path.setAttribute('stroke-linecap', 'round');
      path.setAttribute('stroke-linejoin', 'round');
      icon.append(path);
    }
    zone.append(icon);
    zone.addEventListener('click', activate);
    return zone;
  }

  function makeGallery(images, title, openPreview, { inlineNavigation = false } = {}) {
    const gallery = document.createElement('div');
    gallery.className = 'detail-gallery-wrap';
    if (!images.length) return gallery;
    const aspect = document.createElement('div'), track = document.createElement('div');
    aspect.className = 'detail-gallery-stage';
    track.className = 'detail-gallery-track';
    const counter = document.createElement('div'), thumbs = document.createElement('div');
    counter.className = 'detail-gallery-count';
    thumbs.className = 'detail-thumbnails';
    let current = 0, swipeUntil = 0;
    function goTo(index) {
      const previous = current;
      current = (index + images.length) % images.length;
      track.children[previous].inert = previous !== current;
      track.children[current].inert = false;
      track.style.transform = 'translateX(-' + current * 100 + '%)';
      counter.textContent = images.length > 1 ? current + 1 + ' / ' + images.length : '';
      if (thumbs.children.length) {
        thumbs.children[previous].setAttribute('aria-pressed', 'false');
        thumbs.children[current].setAttribute('aria-pressed', 'true');
        revealThumb(thumbs, thumbs.children[current]);
      }
    }

    images.forEach((src, index) => {
      const slide = document.createElement('div'), wrap = document.createElement('div');
      slide.className = 'detail-gallery-slide';
      slide.inert = index !== 0;
      wrap.className = 'img-wrap';
      const img = document.createElement('img');
      img.alt = title + '，第 ' + (index + 1) + ' 张';
      img.loading = 'lazy';
      wrap.append(img, imgSkeletonFrag());
      bindImgEvents(img);
      img.src = src;
      if (!inlineNavigation) {
        const zoom = document.createElement('button');
        zoom.type = 'button';
        zoom.className = 'detail-gallery-open';
        zoom.setAttribute('aria-label', '放大查看「' + title + '」第 ' + (index + 1) + ' 张图片');
        zoom.addEventListener('click', () => {
          if (Date.now() >= swipeUntil) openPreview(src, index, goTo, zoom);
        });
        slide.append(zoom);
      }
      slide.append(wrap);
      track.append(slide);

      if (images.length === 1 || inlineNavigation) return;
      const thumb = document.createElement('button'), pic = document.createElement('img');
      const label = '查看第 ' + (index + 1) + ' 张图片';
      thumb.type = 'button';
      thumb.className = 'detail-thumb';
      thumb.setAttribute('aria-label', label);
      thumb.setAttribute('aria-pressed', String(index === 0));
      pic.alt = '';
      pic.loading = 'lazy';
      thumb.append(pic);
      watchResourceImage(pic, ok => {
        thumb.toggleAttribute('data-image-failed', !ok);
        delete thumb.dataset.imageRetrying;
        thumb.setAttribute('aria-label', ok ? label : '第 ' + (index + 1) + ' 张缩略图加载失败，重新加载');
      });
      pic.src = src;
      thumb.addEventListener('click', () => {
        if (thumb.hasAttribute('data-image-failed')) {
          if (!thumb.dataset.imageRetrying) {
            thumb.dataset.imageRetrying = '1';
            reloadResourceImage(pic);
          }
          return;
        }
        goTo(index);
      });
      thumbs.append(thumb);
    });
    aspect.append(track, counter);
    gallery.append(aspect);
    if (images.length > 1) {
      for (const direction of [-1, 1]) aspect.append(arrow(direction, () => {
        if (Date.now() >= swipeUntil) goTo(current + direction);
      }));
      listenForSwipe(aspect, direction => {
        swipeUntil = Date.now() + 500;
        goTo(current + direction);
      });
    }
    if (images.length > 1 && inlineNavigation) {
      aspect.classList.add('detail-gallery-inline');
      aspect.tabIndex = 0;
      aspect.setAttribute('role', 'group');
      aspect.setAttribute('aria-label', title + '，游戏图片');
      counter.setAttribute('role', 'status');
      aspect.addEventListener('click', event => {
        if (event.target.closest('button') || Date.now() < swipeUntil) return;
        const bounds = aspect.getBoundingClientRect();
        goTo(current + (event.clientX < bounds.left + bounds.width / 2 ? -1 : 1));
        aspect.focus({ preventScroll: true });
      });
      aspect.addEventListener('keydown', event => {
        if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
        switch (event.key) {
          case 'ArrowLeft': goTo(current - 1); break;
          case 'ArrowRight': goTo(current + 1); break;
          case 'Home': goTo(0); break;
          case 'End': goTo(images.length - 1); break;
          default: return;
        }
        event.preventDefault();
      });
    }
    if (thumbs.children.length) {
      thumbs.setAttribute('role', 'group');
      thumbs.setAttribute('aria-label', '选择作品图片');
      thumbs.addEventListener('keydown', event => {
        const focused = Array.prototype.indexOf.call(thumbs.children, event.target);
        if (focused < 0 || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
        let index;
        switch (event.key) {
          case 'ArrowLeft': index = Math.max(0, focused - 1); break;
          case 'ArrowRight': index = Math.min(images.length - 1, focused + 1); break;
          case 'Home': index = 0; break;
          case 'End': index = images.length - 1; break;
          default: return;
        }
        event.preventDefault();
        goTo(index);
        thumbs.children[index].focus({ preventScroll: true });
      });
      gallery.append(makeThumbNav(thumbs));
    }
    goTo(0);
    return gallery;
  }

  window.ResourceGallery = { makeGallery, showPreviewImage, listenForSwipe, bindImgEvents, imgSkeletonFrag };
})();
