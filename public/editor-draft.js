/**
 * 编辑器的本地草稿
 *
 * 为什么需要：点「编辑分类 / 管理标签」会跳到别的页面，再回来时页面重新加载，
 * 没保存的正文就没了。把表单内容存进 localStorage，回来时自动恢复。
 *
 * 保存成功后会清掉，不会影响下次新建。
 */
(function () {
    const PREFIX = 'blog-editor-draft:';

    /** @param {string} key */
    function storageKey(key) {
        return PREFIX + key;
    }

    /**
     * @param {string} key 例如 'new' 或 'edit:29'
     * @param {() => any} collect 取当前表单快照
     * @param {(data: any) => void} restore 把快照写回表单
     * @param {HTMLElement} anchor 提示条插在它前面
     */
    function attach(key, collect, restore, anchor) {
        const storage = window.localStorage;
        let timer = 0;

        function save() {
            try {
                storage.setItem(storageKey(key), JSON.stringify(collect()));
            } catch (err) {
                // 隐私模式下可能写不了，忽略
            }
        }

        function scheduleSave() {
            window.clearTimeout(timer);
            timer = window.setTimeout(save, 400);
        }

        function clear() {
            try {
                storage.removeItem(storageKey(key));
            } catch (err) {
                // 忽略
            }
        }

        function restoreIfAny() {
            let raw = '';
            try {
                raw = storage.getItem(storageKey(key)) || '';
            } catch (err) {
                return;
            }

            if (!raw) return;

            let data;
            try {
                data = JSON.parse(raw);
            } catch (err) {
                return;
            }

            if (!data) return;

            restore(data);
            showHint();
        }

        function showHint() {
            const hint = document.createElement('p');
            hint.className = 'restore-hint';
            hint.textContent = '已恢复上次没保存的内容。';

            const discard = document.createElement('button');
            discard.type = 'button';
            discard.className = 'link-button';
            discard.textContent = '放弃并清空';
            discard.addEventListener('click', () => {
                clear();
                hint.remove();
            });

            hint.appendChild(discard);
            anchor.parentElement.insertBefore(hint, anchor);
        }

        return {
            /** 监听表单内容变化，自动存（input / change / click 都会触发） */
            watch(elements) {
                for (const element of elements) {
                    element.addEventListener('input', scheduleSave);
                    element.addEventListener('change', scheduleSave);
                    element.addEventListener('click', scheduleSave);
                }
            },
            restoreIfAny,
            clear,
        };
    }

    /** @type {any} */ (window).createEditorDraft = attach;
})();
