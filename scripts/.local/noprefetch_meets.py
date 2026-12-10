# Kyle 2026-12-08: dual links (like wrestler links) prefetched their pages in the background (~118k server renders in 3 days). Add
# prefetch={false} to every <Link> whose href points at a wrestler profile. Dry run unless --apply.
import re, sys, pathlib
apply = '--apply' in sys.argv
roots = ['src/app/(site)', 'src/components']
changed = {}
for root in roots:
    for p in pathlib.Path(root).rglob('*.tsx'):
        s = p.read_text(); out = []; i = 0; n = 0
        while True:
            j = s.find('<Link', i)
            if j < 0: out.append(s[i:]); break
            # the opening tag: up to the first '>' that isn't part of '=>' and is at brace depth 0
            k = j + 5; depth = 0
            while k < len(s):
                c = s[k]
                if c == '{': depth += 1
                elif c == '}': depth -= 1
                elif c == '>' and depth == 0 and s[k-1] != '=': break
                k += 1
            tag = s[j:k]
            if 'href' in tag and '/meets/' in tag and 'prefetch=' not in tag:
                out.append(s[i:j] + '<Link prefetch={false}' + s[j+5:k]); n += 1
            else:
                out.append(s[i:k])
            i = k
        if n:
            changed[str(p)] = n
            if apply: p.write_text(''.join(out))
for f, n in sorted(changed.items()): print(f'{n:3d}  {f}')
print('total links:', sum(changed.values()), 'in', len(changed), 'files', '(written)' if apply else '(dry run)')
