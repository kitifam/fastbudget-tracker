// ===================================================
// Templates Component — จัดการรายการ Template (recurrent_income_or_expense)
// ===================================================

const TemplatesPage = {
  userId: null,
  templates: [],
  categories: [],
  accounts: [],

  async render(userId) {
    this.userId = userId;
    const [templates, categories, accounts] = await Promise.all([
      DB.getRecurrent(userId),
      DB.getCategories(userId),
      DB.getAccounts(userId)
    ]);
    this.templates = templates;
    this.categories = categories;
    this.accounts = accounts;

    return `
      <div class="page-transition">
        <!-- Mobile header -->
        <div class="lg:hidden bg-blue-600 -mx-2 sm:-mx-4 md:-mx-6 -mt-2 sm:-mt-4 md:-mt-6 px-4 py-3 mb-5 flex items-center justify-between shadow-md">
          <h1 class="text-white font-bold text-lg">Templates</h1>
          <button onclick="TemplatesPage.openModal()" class="bg-white/20 hover:bg-white/30 text-white p-2 rounded-full transition-colors">
            <i data-lucide="plus" class="w-5 h-5"></i>
          </button>
        </div>
        <!-- Desktop header -->
        <div class="hidden lg:flex lg:items-center justify-between gap-4 mb-6">
          <div>
            <h1 class="text-2xl font-bold text-slate-800">Templates</h1>
            <p class="text-sm text-slate-500 mt-1">รายการที่ใช้บ่อย — เพิ่มธุรกรรมได้รวดเร็ว</p>
          </div>
          <button onclick="TemplatesPage.openModal()"
            class="inline-flex items-center gap-2 bg-indigo-600 hover:bg-indigo-700 text-white px-4 py-2.5 rounded-xl text-sm font-bold transition-all shadow-lg shadow-indigo-100">
            <i data-lucide="plus" class="w-4 h-4"></i>
            เพิ่ม Template
          </button>
        </div>

        <div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          ${this.templates.length === 0 ? this._renderEmpty() : this.templates.map(t => this._renderCard(t)).join('')}
        </div>
      </div>

      <!-- Modal -->
      <div id="tmpl-modal" class="hidden fixed inset-0 z-50 flex items-center justify-center p-4">
        <div class="absolute inset-0 bg-slate-900/40 backdrop-blur-sm" onclick="TemplatesPage.closeModal()"></div>
        <div id="tmpl-modal-content" class="relative bg-white rounded-3xl shadow-2xl w-full max-w-md overflow-hidden animate-in fade-in zoom-in duration-200">
        </div>
      </div>
    `;
  },

  _renderEmpty() {
    return `
      <div class="col-span-full py-20 flex flex-col items-center justify-center text-slate-400 bg-white rounded-3xl border-2 border-dashed border-slate-100">
        <div class="w-20 h-20 bg-slate-50 rounded-full flex items-center justify-center mb-4">
          <i data-lucide="copy" class="w-10 h-10 opacity-20"></i>
        </div>
        <p class="text-lg font-medium">ยังไม่มี Template</p>
        <p class="text-sm opacity-60">สร้าง Template เพื่อบันทึกรายการที่ใช้ซ้ำได้รวดเร็วขึ้น</p>
      </div>
    `;
  },

  _renderCard(t) {
    const icon = t.categories?.icon || 'tag';
    const color = '#94a3b8';
    const typeColor = t.type === 'income' ? 'text-emerald-600' : 'text-rose-600';
    const typeBg = t.type === 'income' ? 'bg-emerald-50' : 'bg-rose-50';
    return `
      <div class="bg-white rounded-2xl p-5 shadow-sm border border-slate-100 hover:shadow-md transition-all group">
        <div class="flex items-center gap-3 mb-3">
          <div class="w-11 h-11 rounded-2xl flex items-center justify-center shrink-0 ${typeBg}">
            <i data-lucide="${icon}" class="w-5 h-5 ${typeColor}"></i>
          </div>
          <div class="flex-1 min-w-0">
            <h3 class="font-bold text-slate-800 truncate">${t.name || t.categories?.name || ''}</h3>
            <p class="text-xs text-slate-400 truncate">${t.categories?.name || ''} · ${t.accounts?.name || ''}</p>
          </div>
          <div class="text-right shrink-0">
            <p class="text-base font-bold ${typeColor}">${t.type === 'income' ? '+' : '-'}${parseFloat(t.amount).toLocaleString()}</p>
          </div>
        </div>

        ${t.from_or_to ? `<p class="text-xs text-slate-400 mb-3 truncate"><i data-lucide="user" class="w-3 h-3 inline mr-1"></i>${t.from_or_to}</p>` : ''}
        ${t.note ? `<p class="text-xs text-slate-400 mb-3 truncate"><i data-lucide="message-square" class="w-3 h-3 inline mr-1"></i>${t.note}</p>` : ''}

        <div class="flex gap-2 opacity-0 group-hover:opacity-100 transition-opacity pt-2 border-t border-slate-50">
          <button onclick="TemplatesPage.useTemplate(${t.id})"
            class="flex-1 py-1.5 text-xs font-bold bg-indigo-50 text-indigo-600 rounded-xl hover:bg-indigo-100 transition-all flex items-center justify-center gap-1">
            <i data-lucide="zap" class="w-3 h-3"></i> ใช้งาน
          </button>
          <button onclick="TemplatesPage.openModal(${t.id})"
            class="p-1.5 text-slate-400 hover:text-indigo-600 hover:bg-indigo-50 rounded-xl transition-all">
            <i data-lucide="pencil" class="w-4 h-4"></i>
          </button>
          <button onclick="TemplatesPage.confirmDelete(${t.id})"
            class="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-xl transition-all">
            <i data-lucide="trash-2" class="w-4 h-4"></i>
          </button>
        </div>
      </div>
    `;
  },

  openModal(id = null) {
    const t = id ? this.templates.find(x => x.id === id) : null;
    const isEdit = !!t;

    document.getElementById('tmpl-modal').classList.remove('hidden');
    const curType = t?.type || 'expense';

    document.getElementById('tmpl-modal-content').innerHTML = `
      <div class="p-6 border-b border-slate-100 flex items-center justify-between">
        <h2 class="text-xl font-bold text-slate-800">${isEdit ? 'แก้ไข Template' : 'เพิ่ม Template'}</h2>
        <button onclick="TemplatesPage.closeModal()" class="p-2 hover:bg-slate-100 rounded-full transition-colors">
          <i data-lucide="x" class="w-5 h-5 text-slate-400"></i>
        </button>
      </div>

      <div class="p-6 space-y-4 max-h-[70vh] overflow-y-auto custom-scrollbar">
        <div class="grid grid-cols-2 gap-3">
          <button onclick="TemplatesPage.setType('expense')" id="tmpl-btn-exp"
            class="py-3 rounded-2xl text-sm font-bold border-2 transition-all flex items-center justify-center gap-2
            ${curType === 'expense' ? 'border-rose-500 bg-rose-50 text-rose-600' : 'border-slate-100 text-slate-400'}">
            <i data-lucide="trending-down" class="w-4 h-4"></i> รายจ่าย
          </button>
          <button onclick="TemplatesPage.setType('income')" id="tmpl-btn-inc"
            class="py-3 rounded-2xl text-sm font-bold border-2 transition-all flex items-center justify-center gap-2
            ${curType === 'income' ? 'border-emerald-500 bg-emerald-50 text-emerald-600' : 'border-slate-100 text-slate-400'}">
            <i data-lucide="trending-up" class="w-4 h-4"></i> รายรับ
          </button>
        </div>

        <div>
          <label class="block text-[10px] font-bold text-slate-400 uppercase mb-1 ml-1">ชื่อ Template</label>
          <input type="text" id="tmpl-name" value="${t?.name || ''}" placeholder="เช่น ค่าอาหารเที่ยง, Netflix"
            class="w-full px-4 py-3 bg-slate-50 border border-slate-100 rounded-2xl text-sm font-bold focus:outline-none focus:ring-2 focus:ring-indigo-500/20">
        </div>

        <div>
          <label class="block text-[10px] font-bold text-slate-400 uppercase mb-1 ml-1">จำนวนเงิน</label>
          <input type="number" id="tmpl-amount" value="${t?.amount || ''}" placeholder="0.00"
            class="w-full px-4 py-3 bg-slate-50 border border-slate-100 rounded-2xl text-lg font-bold focus:outline-none focus:ring-2 focus:ring-indigo-500/20 font-number">
        </div>

        <div class="grid grid-cols-2 gap-4">
          <div>
            <label class="block text-[10px] font-bold text-slate-400 uppercase mb-1 ml-1">หมวดหมู่</label>
            <select id="tmpl-category" class="w-full px-4 py-3 bg-slate-50 border border-slate-100 rounded-2xl text-sm font-bold focus:outline-none">
              ${this._categoryOptions(curType, t?.category_id)}
            </select>
          </div>
          <div>
            <label class="block text-[10px] font-bold text-slate-400 uppercase mb-1 ml-1">บัญชี</label>
            <select id="tmpl-account" class="w-full px-4 py-3 bg-slate-50 border border-slate-100 rounded-2xl text-sm font-bold focus:outline-none">
              ${this.accounts.map(a => `<option value="${a.id}" ${t?.account_id === a.id ? 'selected' : ''}>${a.name}</option>`).join('')}
            </select>
          </div>
        </div>

        <div>
          <label class="block text-[10px] font-bold text-slate-400 uppercase mb-1 ml-1">โอนให้/รับจาก</label>
          <input type="text" id="tmpl-fromto" value="${t?.from_or_to || ''}" placeholder="ชื่อบุคคลหรือร้านค้า"
            class="w-full px-4 py-3 bg-slate-50 border border-slate-100 rounded-2xl text-sm font-bold focus:outline-none">
        </div>

        <div>
          <label class="block text-[10px] font-bold text-slate-400 uppercase mb-1 ml-1">หมายเหตุ</label>
          <input type="text" id="tmpl-note" value="${t?.note || ''}" placeholder="หมายเหตุเพิ่มเติม"
            class="w-full px-4 py-3 bg-slate-50 border border-slate-100 rounded-2xl text-sm font-bold focus:outline-none">
        </div>
      </div>

      <div class="p-6 border-t border-slate-100 flex gap-3">
        <button onclick="TemplatesPage.closeModal()" class="flex-1 py-3 border border-slate-200 rounded-2xl text-sm font-bold text-slate-500 hover:bg-slate-50 transition-all">ยกเลิก</button>
        <button onclick="TemplatesPage.save(${id || 'null'})" class="flex-1 py-3 bg-indigo-600 text-white rounded-2xl text-sm font-bold hover:bg-indigo-700 shadow-lg shadow-indigo-100 transition-all active:scale-95">
          ${isEdit ? 'บันทึก' : 'สร้าง Template'}
        </button>
      </div>
    `;
    lucide.createIcons();
  },

  _categoryOptions(type, selectedId = null) {
    const typeCats = this.categories.filter(c => c.type === type);
    const tree = DB.buildCategoryTree(typeCats);
    return tree.map(root => {
      if (root.children && root.children.length > 0) {
        return `
          <optgroup label="${root.name}">
            <option value="${root.id}" ${selectedId === root.id ? 'selected' : ''}>${root.name} (ทั้งหมวด)</option>
            ${root.children.map(sub => `<option value="${sub.id}" ${selectedId === sub.id ? 'selected' : ''}>  └ ${sub.name}</option>`).join('')}
          </optgroup>
        `;
      }
      return `<option value="${root.id}" ${selectedId === root.id ? 'selected' : ''}>${root.name}</option>`;
    }).join('');
  },

  setType(type) {
    const btnExp = document.getElementById('tmpl-btn-exp');
    const btnInc = document.getElementById('tmpl-btn-inc');
    const catSel = document.getElementById('tmpl-category');
    if (type === 'expense') {
      btnExp.className = 'py-3 rounded-2xl text-sm font-bold border-2 transition-all flex items-center justify-center gap-2 border-rose-500 bg-rose-50 text-rose-600';
      btnInc.className = 'py-3 rounded-2xl text-sm font-bold border-2 transition-all flex items-center justify-center gap-2 border-slate-100 text-slate-400';
    } else {
      btnExp.className = 'py-3 rounded-2xl text-sm font-bold border-2 transition-all flex items-center justify-center gap-2 border-slate-100 text-slate-400';
      btnInc.className = 'py-3 rounded-2xl text-sm font-bold border-2 transition-all flex items-center justify-center gap-2 border-emerald-500 bg-emerald-50 text-emerald-600';
    }
    catSel.innerHTML = this._categoryOptions(type);
  },

  closeModal() {
    document.getElementById('tmpl-modal').classList.add('hidden');
  },

  async save(id) {
    const type = document.getElementById('tmpl-btn-inc').classList.contains('border-emerald-500') ? 'income' : 'expense';
    const data = {
      type,
      name: document.getElementById('tmpl-name').value.trim(),
      amount: parseFloat(document.getElementById('tmpl-amount').value || 0),
      category_id: parseInt(document.getElementById('tmpl-category').value),
      account_id: parseInt(document.getElementById('tmpl-account').value),
      from_or_to: document.getElementById('tmpl-fromto').value.trim(),
      note: document.getElementById('tmpl-note').value.trim()
    };

    if (!data.category_id) return Toast.show('กรุณาเลือกหมวดหมู่', 'warning');
    if (!data.account_id) return Toast.show('กรุณาเลือกบัญชี', 'warning');

    if (id) data.id = id;
    Toast.show('กำลังบันทึก...', 'info');
    const { error } = await DB.saveRecurrent(data);
    if (error) {
      Toast.show('ไม่สามารถบันทึกได้: ' + error.message, 'error');
    } else {
      Toast.show('บันทึก Template เรียบร้อย', 'success');
      this.closeModal();
      document.getElementById('page-content').innerHTML = await this.render(this.userId);
      lucide.createIcons();
    }
  },

  useTemplate(id) {
    const t = this.templates.find(x => x.id === id);
    if (!t) return;
    // Store template data for the transaction form to pick up
    window._templatePrefill = {
      type: t.type,
      amount: t.amount,
      category: t.category,
      account: t.account,
      from_or_to: t.from_or_to,
      note: t.note
    };
    Toast.show(`กำลังเปิดฟอร์ม: ${t.name}`, 'info');
    navigate('transactions');
  },

  async confirmDelete(id) {
    const t = this.templates.find(x => x.id === id);
    if (!confirm(`ลบ Template "${t?.name || id}"?`)) return;
    const { error } = await DB.deleteRecurrent(id);
    if (error) {
      Toast.show('ลบไม่สำเร็จ: ' + error.message, 'error');
    } else {
      Toast.show('ลบ Template เรียบร้อย', 'success');
      document.getElementById('page-content').innerHTML = await this.render(this.userId);
      lucide.createIcons();
    }
  }
};
