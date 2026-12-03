/**
 * 标签输入控件
 *
 * - 回车 / 英文逗号 / 中文逗号 / 空格 都能确认一个标签
 * - 输入时按关键字过滤已有标签，显示候选
 * - 点击候选直接加入；点 × 删除
 * - 空输入框按退格删除最后一个
 * - 真实值写进隐藏的 <input name="tags">，用英文逗号连接
 */
(function () {
    /**
     * @param {HTMLElement} root 外层容器（包含 .tag-chips / .tag-field / .tag-suggest / input[type=hidden]）
     * @param {string[]} allTags 候选标签
     * @param {string[]} initial 已经有了的标签
     */
    function createTagInput(root, allTags, initial) {
        const chips = /** @type {HTMLElement} */ (root.querySelector('.tag-chips'));
        const field = /** @type {HTMLInputElement} */ (root.querySelector('.tag-field'));
        const suggest = /** @type {HTMLElement} */ (root.querySelector('.tag-suggest'));
        const hidden = /** @type {HTMLInputElement} */ (root.querySelector('input[type="hidden"]'));

        /** @type {string[]} */
        const tags = [...(initial || [])];
        /** @type {string[]} */
        let candidates = [...(allTags || [])];

        function sync() {
            hidden.value = tags.join(',');
        }

        function renderChips() {
            chips.innerHTML = '';

            tags.forEach((tag, index) => {
                const chip = document.createElement('span');
                chip.className = 'tag-chip';
                chip.textContent = tag;

                const remove = document.createElement('button');
                remove.type = 'button';
                remove.className = 'tag-chip-remove';
                remove.textContent = '×';
                remove.title = '移除';
                remove.addEventListener('click', () => {
                    tags.splice(index, 1);
                    renderChips();
                });

                chip.appendChild(remove);
                chips.appendChild(chip);
            });

            sync();
        }

        function hideSuggest() {
            suggest.hidden = true;
            suggest.innerHTML = '';
        }

        function showSuggest(matches) {
            if (!matches.length) {
                hideSuggest();
                return;
            }

            suggest.innerHTML = '';
            for (const name of matches) {
                const item = document.createElement('li');
                item.textContent = name;
                // 用 mousedown：比 click 早，避免输入框 blur 先触发
                item.addEventListener('mousedown', (event) => {
                    event.preventDefault();
                    addTag(name);
                });
                suggest.appendChild(item);
            }

            suggest.hidden = false;
        }

        function updateSuggest() {
            const query = field.value.trim().toLowerCase();
            if (!query) {
                hideSuggest();
                return;
            }

            const matches = candidates
                .filter((name) => name.toLowerCase().includes(query) && !tags.includes(name))
                .slice(0, 8);

            showSuggest(matches);
        }

        function addTag(raw) {
            const name = String(raw).trim();
            field.value = '';

            if (!name) {
                hideSuggest();
                return;
            }

            if (!tags.includes(name)) {
                tags.push(name);
                renderChips();
            }

            // 新加的标签也进候选池，方便下次选
            if (!candidates.includes(name)) {
                candidates.push(name);
            }

            hideSuggest();
        }

        field.addEventListener('input', updateSuggest);

        field.addEventListener('keydown', (event) => {
            // 中文输入法正在选字时，回车/空格是用来选候选词的，不能当分隔符
            if (event.isComposing) return;

            const isSeparator =
                event.key === 'Enter' ||
                event.key === ',' ||
                event.key === '，' ||
                event.key === '、' ||
                event.key === ' ';

            if (isSeparator) {
                if (field.value.trim()) {
                    // 有内容：当成分隔符，确认标签
                    event.preventDefault();
                    addTag(field.value);
                }
                // 内容为空时回车 → 不拦截，让表单正常提交
                return;
            }

            if (event.key === 'Backspace' && field.value === '' && tags.length) {
                tags.pop();
                renderChips();
            }

            if (event.key === 'Escape') {
                hideSuggest();
            }
        });

        // 光标离开时，把没确认的内容也收进去
        field.addEventListener('blur', () => {
            if (field.value.trim()) addTag(field.value);
            hideSuggest();
        });

        renderChips();

        return {
            /** 用已有标签初始化（编辑页） */
            setTags(next) {
                tags.length = 0;
                tags.push(...(next || []));
                renderChips();
            },
            /** 候选列表加载完后回填 */
            setCandidates(next) {
                candidates = [...(next || [])];
            },
        };
    }

    /** @type {any} */ (window).createTagInput = createTagInput;
})();
