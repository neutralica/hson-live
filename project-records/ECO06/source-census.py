#!/usr/bin/env python3
"""Count tracked physical code lines on named exact trees using git archive."""
import io,json,subprocess,tarfile
refs=['dcf08b58e2fbb10320b3d5587cad3a2a2714f7ae','a9490f254425aeecfa9c9666ab84b9834fed6c04','8c8daee0e71c391b1b149141719115ae9f391e36','6ebf0ddcbbea4c71c03ddb84240d2683081cb2c2','ae4eaef77b81465e98f7b9fbcb412bf6734fdd83']
exts=('.js','.jsx','.mjs','.cjs','.ts','.tsx','.mts','.cts')
results=[]
for ref in refs:
    data=subprocess.check_output(['git','archive',ref,'src','tests','scripts','editors'])
    code=src=files=srcfiles=0
    with tarfile.open(fileobj=io.BytesIO(data)) as archive:
        for m in archive:
            if not m.isfile() or not m.name.endswith(exts): continue
            b=archive.extractfile(m).read()
            lines=b.count(b'\n')+int(bool(b) and not b.endswith(b'\n'))
            code+=lines; files+=1
            if m.name.startswith('src/'): src+=lines; srcfiles+=1
    tree=subprocess.check_output(['git','rev-parse',ref+'^{tree}'],text=True).strip()
    results.append(dict(commit=ref,tree=tree,allCodeLines=code,allCodeFiles=files,srcLines=src,srcFiles=srcfiles))
print(json.dumps(dict(extensions=exts,roots=['src','tests','scripts','editors'],method='tracked regular files; newline count plus final unterminated line',results=results),indent=2))
