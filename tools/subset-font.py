"""
字体子集化：把一个中文字体裁成只包含常用字的 woff2

为什么要自己写：`python -m fontTools.subset --output-file=...` 在 PowerShell 里
传参会被吞掉（输出路径被当成字形名），用 API 最稳。

用法：
    python tools/subset-font.py <原字体.ttf|otf> <字符文件.txt> <输出.woff2>

字符文件：UTF-8，把所有要保留的字符连在一起（去重与否都行）。

准备运行环境（这台机器上 pip 装不进系统 Python）：
    1. 从 PyPI 下 fonttools 的 py3-none-any wheel 和 brotli 的 cp312-win_amd64 wheel
    2. 用 tar -xf 解开到两个目录
    3. 把这两个目录用分号连起来设进 PYTHONPATH
    4. 再运行本脚本
"""
import sys
from fontTools import subset


def main() -> int:
    if len(sys.argv) != 4:
        print(__doc__)
        return 1

    src, chars_file, out = sys.argv[1:]

    with open(chars_file, encoding='utf-8') as handle:
        text = handle.read()

    codepoints = {ord(ch) for ch in text if ch.strip() or ch == ' '}

    options = subset.Options()
    options.flavor = 'woff2'
    options.layout_features = ['*']
    options.name_IDs = ['*']
    options.notdef_outline = True
    options.drop_tables += ['DSIG']

    font = subset.load_font(src, options)
    subsetter = subset.Subsetter(options=options)
    subsetter.populate(unicodes=codepoints)
    subsetter.subset(font)
    subset.save_font(font, out, options)

    print(f'ok {out} 字形 {len(codepoints)} 个')
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
