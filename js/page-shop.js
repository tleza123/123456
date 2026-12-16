// =============================================
//  Shop Catalog Page
// =============================================
var renderShopSectionSignature = '';

function renderShopSection() {
  var timeReady = typeof DE06 !== 'undefined' && DE06.time ? String(DE06.time.isSynced()) : 'true';
  var signature = JSON.stringify(allTasks) + currentStudentId + ':' + timeReady;
  if (renderShopSectionSignature === signature) return;
  renderShopSectionSignature = signature;
  var container = document.getElementById('shopCatalogContainer');
  if (!container) return;

  var customProducts = allTasks.filter(function(t) { return (t.type === 'booking' || t.type === 'product') && activityIsOpen(t); });

  var baseHtml = '' +
    '<div class="product-card">' +
      '<div>' +
        '<img src="Pre-order shirt de06 - 3.png" width="1080" height="1350" srcset="media/product-3-320.webp 320w, media/product-3-640.webp 640w, media/product-3-960.webp 960w" sizes="(max-width: 639px) 90vw, (max-width: 1023px) 45vw, 32rem" class="product-thumb" loading="lazy" decoding="async" onclick="openLightbox(\'07E47613-B049-450F-9185-E6C68EF5604E.jpeg\')" alt="ภาพประกอบเสื้อช็อป DE 06" role="button" tabindex="0">' +
        '<div class="product-tag-row">' +
          '<span class="product-status-open">เปิดสั่งจอง</span>' +
          '<span class="product-price-tag">' + PRICE_PER_SHIRT.toLocaleString('th-TH') + ' - ' + (PRICE_PER_SHIRT + EXTRA_PRICE).toLocaleString('th-TH') + ' บาท</span>' +
        '</div>' +
        '<h3 class="product-card-title">เสื้อช็อปสาขาวิชา DE 06</h3>' +
        '<p class="product-card-desc">ผ้าคอมทวิว ปักโลโก้สาขาวิชา Digital Entrepreneur</p>' +
      '</div>' +
      '<button type="button" class="ui-btn ui-btn-success ui-btn-block product-card-btn" onclick="goToSection(\'booking-section\')"><span>จองเสื้อช็อป</span>' + Icons.arrowRight + '</button>' +
    '</div>' +

    '<div class="product-card">' +
      '<div>' +
        '<img src="IMG_3102.jpeg" width="1129" height="1451" srcset="media/product-1-320.webp 320w, media/product-1-640.webp 640w, media/product-1-960.webp 960w" sizes="(max-width: 639px) 90vw, (max-width: 1023px) 45vw, 32rem" class="product-thumb" loading="lazy" decoding="async" onclick="openLightbox(\'IMG_3102.jpeg\')" alt="ภาพประกอบเสื้อยืดกิจกรรม DE 06" role="button" tabindex="0">' +
        '<div class="product-tag-row">' +
          '<span class="product-status-soon">เร็วๆ นี้</span>' +
          '<span class="product-price-tag">199 บาท</span>' +
        '</div>' +
        '<h3 class="product-card-title">เสื้อยืดกิจกรรมสาขา DE 06</h3>' +
        '<p class="product-card-desc">เสื้อยืดคอกลมผ้า Cotton 100% สำหรับใส่ร่วมกิจกรรมสาขา</p>' +
      '</div>' +
      '<button type="button" class="ui-btn ui-btn-secondary ui-btn-block product-card-btn" disabled>เปิดจองเร็วๆ นี้</button>' +
    '</div>' +

    '<div class="product-card">' +
      '<div>' +
        '<img src="755732903_3416811905158788_5651129749747833900_n.jpg" width="1129" height="1451" srcset="media/product-0-320.webp 320w, media/product-0-640.webp 640w, media/product-0-960.webp 960w" sizes="(max-width: 639px) 90vw, (max-width: 1023px) 45vw, 32rem" class="product-thumb" loading="lazy" decoding="async" onclick="openLightbox(\'755732903_3416811905158788_5651129749747833900_n.jpg\')" alt="ภาพประกอบของที่ระลึก DE 06" role="button" tabindex="0">' +
        '<div class="product-tag-row">' +
          '<span class="product-status-soon">เร็วๆ นี้</span>' +
          '<span class="product-price-tag">59 บาท</span>' +
        '</div>' +
        '<h3 class="product-card-title">ของที่ระลึกและเข็มกลัด DE 06</h3>' +
        '<p class="product-card-desc">พวงกุญแจอะคริลิคและเข็มกลัดโลหะลาย DE 06</p>' +
      '</div>' +
      '<button type="button" class="ui-btn ui-btn-secondary ui-btn-block product-card-btn" disabled>เปิดจองเร็วๆ นี้</button>' +
    '</div>';

  var customHtml = customProducts.map(function(item) {
    var img = item.imageUrl || 'Pre-order shirt de06 - 3.png';
    var actionStr = 'goToSection(' + JSON.stringify(item.type === 'booking' ? 'booking-section' : 'dynamic-' + item.id) + ')';
    var rawPrice = item.type === 'product'
      ? Number(item.salePrice !== '' && item.salePrice != null && Number(item.salePrice) < Number(item.price) ? item.salePrice : item.price)
      : NaN;
    var priceLabel = item.type === 'product'
      ? (Number.isFinite(rawPrice) ? rawPrice.toLocaleString('th-TH') + ' บาท' : 'ไม่ระบุราคา')
      : (item.price || 'ไม่ระบุราคา');
    return '<div class="product-card">' +
      '<div>' +
        '<img src="' + DE06.image(img) + '" class="product-thumb" loading="lazy" decoding="async" onclick="openLightbox(' + DE06.arg(img) + ')" alt="ภาพประกอบสินค้า DE 06" role="button" tabindex="0">' +
        '<div class="product-tag-row">' +
          '<span class="product-status-open">เปิดจำหน่าย</span>' +
          '<span class="product-price-tag">' + escapeHtml(priceLabel) + '</span>' +
        '</div>' +
        '<h3 class="product-card-title">' + escapeHtml(stripEmojis(item.title)) + '</h3>' +
        '<p class="product-card-desc">' + escapeHtml(stripEmojis(item.desc || '')) + '</p>' +
      '</div>' +
      '<button type="button" class="ui-btn ui-btn-success ui-btn-block product-card-btn" onclick="' + escapeHtml(actionStr) + '"><span>สั่งจองสินค้า</span>' + Icons.arrowRight + '</button>' +
    '</div>';
  }).join('');

  var firstRender = !container._staggered;
  container.innerHTML = baseHtml + customHtml;
  if (firstRender) {
    container._staggered = true;
    if (container.classList) container.classList.add('ui-stagger');
  }
}

window.onDE06ConfigReady = function() {
  renderShopSection();
};

window.addEventListener('DOMContentLoaded', function() {
  if (!requireStudentSession()) return;
  renderShopSection();
  loadConfigFromFirestore();
});
