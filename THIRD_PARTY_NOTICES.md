# Third-party notices

## Tree-sitter Markdown grammars

The bundled `tree-sitter-markdown` and `tree-sitter-markdown_inline` WebAssembly grammars are distributed under the MIT License.

Copyright (c) 2021 Matthias Deiml

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.

## web-tree-sitter

The bundled `web-tree-sitter` runtime is distributed under the MIT License.

Copyright (c) 2018 Max Brunsfeld

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.

## Other bundled production dependencies

The following packages are included directly or transitively in the production
webview bundle. Versions are from `pnpm-lock.yaml`.

| Package | Version | License | Project |
| --- | --- | --- | --- |
| `@codemirror/lang-sql` | 6.10.0 | MIT | [codemirror/lang-sql](https://github.com/codemirror/lang-sql) |
| `@codemirror/language` | 6.13.1 | MIT | [codemirror/language](https://github.com/codemirror/language) |
| `@codemirror/legacy-modes` | 6.5.5 | MIT | [codemirror/legacy-modes](https://github.com/codemirror/legacy-modes) |
| `@codemirror/state` | 6.7.6 | MIT | [codemirror/state](https://github.com/codemirror/state) |
| `@codemirror/streamparser` | 6.0.0 | MIT | [codemirror/streamparser](https://code.haverbeke.berlin/codemirror/streamparser) |
| `@codemirror/view` | 6.44.2 | MIT | [codemirror/view](https://github.com/codemirror/view) |
| `@lezer/common` | 1.5.7 | MIT | [lezer-parser/common](https://github.com/lezer-parser/common) |
| `@lezer/cpp` | 1.1.6 | MIT | [lezer-parser/cpp](https://github.com/lezer-parser/cpp) |
| `@lezer/css` | 1.3.9 | MIT | [lezer-parser/css](https://github.com/lezer-parser/css) |
| `@lezer/go` | 1.0.1 | MIT | [lezer-parser/go](https://github.com/lezer-parser/go) |
| `@lezer/highlight` | 1.2.5 | MIT | [lezer-parser/highlight](https://github.com/lezer-parser/highlight) |
| `@lezer/html` | 1.3.13 | MIT | [lezer-parser/html](https://github.com/lezer-parser/html) |
| `@lezer/java` | 1.2.1 | MIT | [lezer-parser/java](https://github.com/lezer-parser/java) |
| `@lezer/javascript` | 1.5.7 | MIT | [lezer-parser/javascript](https://github.com/lezer-parser/javascript) |
| `@lezer/json` | 1.0.3 | MIT | [lezer-parser/json](https://github.com/lezer-parser/json) |
| `@lezer/lr` | 1.4.13 | MIT | [lezer-parser/lr](https://github.com/lezer-parser/lr) |
| `@lezer/python` | 1.1.20 | MIT | [lezer-parser/python](https://github.com/lezer-parser/python) |
| `@lezer/rust` | 1.0.3 | MIT | [lezer-parser/rust](https://github.com/lezer-parser/rust) |
| `@lezer/xml` | 1.0.6 | MIT | [lezer-parser/xml](https://github.com/lezer-parser/xml) |
| `@lezer/yaml` | 1.0.4 | MIT | [lezer-parser/yaml](https://github.com/lezer-parser/yaml) |
| `@marijn/find-cluster-break` | 1.0.4 | MIT | [marijnh/find-cluster-break](https://github.com/marijnh/find-cluster-break) |
| `crabmaid` (incl. its fonts, see [crabmaid](#crabmaid)) | 0.2.0 | Zlib | [tsukinoko-kun/mermaid-rs](https://codeberg.org/tsukinoko-kun/mermaid-rs) |
| `katex` (incl. its fonts) | 0.19.1 | MIT | [KaTeX/KaTeX](https://github.com/KaTeX/KaTeX) |
| `style-mod` | 4.1.5 | MIT | [marijnh/style-mod](https://github.com/marijnh/style-mod) |
| `w3c-keyname` | 2.2.8 | MIT | [marijnh/w3c-keyname](https://github.com/marijnh/w3c-keyname) |

## Electron

The app runs on Electron 45, which is shipped with it (`electron`, MIT License,
Copyright (c) Electron contributors, Copyright (c) 2013-2020 GitHub Inc.,
[electron/electron](https://github.com/electron/electron)). It also prints the PDF export.
Electron contains Chromium and other components under their own licenses; every
build ships them next to the program as `LICENSES.chromium.html`, and Electron's
own license as `LICENSE.electron.txt`.

### MIT-licensed packages

Copyright notices for the MIT-licensed packages above:

- `@codemirror/lang-sql`, `@codemirror/language`, `@codemirror/legacy-modes`, `@codemirror/state`, `@codemirror/streamparser`, `@codemirror/view`: Copyright (C) 2018-2021 by Marijn Haverbeke and others.
- `@lezer/common`, `@lezer/css`, `@lezer/highlight`, `@lezer/html`, `@lezer/javascript`, `@lezer/lr`, `@lezer/rust`, `@lezer/xml`, `style-mod`: Copyright (C) 2018 by Marijn Haverbeke and others.
- `@lezer/cpp`, `@lezer/go`, `@lezer/java`, `@lezer/python`: Copyright (C) 2020 by Marijn Haverbeke and others.
- `@lezer/json`: Copyright (C) 2020 by Marijn Haverbeke, Arun Srinivasan and others.
- `@lezer/yaml`: Copyright (C) 2024 by Marijn Haverbeke and others.
- `@marijn/find-cluster-break`: Copyright (C) 2024 by Marijn Haverbeke.
- `w3c-keyname`: Copyright (C) 2016 by Marijn Haverbeke and others.
- `electron`: Copyright (c) Electron contributors; Copyright (c) 2013-2020 GitHub Inc.

Each package listed above is licensed under the MIT License, except where
another license is also listed. The following MIT terms apply:

MIT License

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.

## crabmaid

`crabmaid` draws the Mermaid diagrams (see `webview/src/editor/mermaid.ts`). It is
distributed under the Zlib License.

Copyright (c) 2026 Frank Mayer

This software is provided 'as-is', without any express or implied warranty.
In no event will the authors be held liable for any damages arising from the
use of this software.

Permission is granted to anyone to use this software for any purpose,
including commercial applications, and to alter it and redistribute it
freely, subject to the following restrictions:

1. The origin of this software must not be misrepresented; you must not
   claim that you wrote the original software. If you use this software in a
   product, an acknowledgment in the product documentation would be
   appreciated but is not required.

2. Altered source versions must be plainly marked as such, and must not
   be misrepresented as being the original software.

3. This notice may not be removed or altered from any source
   distribution.

Its WebAssembly module contains the components below. The list was made from the
`Cargo.lock` of crabmaid 0.2.0 (`cargo tree` for the target `wasm32-unknown-unknown`).

### Code ported from Mermaid and d3-shape

Parts of crabmaid are ports of code from these projects, according to the comments in
its source:

- [Mermaid](https://github.com/mermaid-js/mermaid), MIT License: Copyright (c) 2014 - 2022 Knut Sveidqvist.
- [d3-shape](https://github.com/d3/d3-shape), ISC License: Copyright 2010-2026 Mike Bostock.

The MIT and ISC terms are included above.

### Rust packages in crabmaid

| Package | Version | License | Project |
| --- | --- | --- | --- |
| `adler2` | 2.0.1 | 0BSD OR MIT OR Apache-2.0 | [oyvindln/adler2](https://github.com/oyvindln/adler2) |
| `arrayref` | 0.3.9 | BSD-2-Clause | [droundy/arrayref](https://github.com/droundy/arrayref) |
| `arrayvec` | 0.7.8 | MIT OR Apache-2.0 | [bluss/arrayvec](https://github.com/bluss/arrayvec) |
| `base64` | 0.23.1 | MIT OR Apache-2.0 | [marshallpierce/rust-base64](https://github.com/marshallpierce/rust-base64) |
| `bitflags` | 2.13.2 | MIT OR Apache-2.0 | [bitflags/bitflags](https://github.com/bitflags/bitflags) |
| `bytemuck` | 1.25.2 | Zlib OR Apache-2.0 OR MIT | [Lokathor/bytemuck](https://github.com/Lokathor/bytemuck) |
| `cfg-if` | 1.0.5 | MIT OR Apache-2.0 | [rust-lang/cfg-if](https://github.com/rust-lang/cfg-if) |
| `chrono` | 0.4.45 | MIT OR Apache-2.0 | [chronotope/chrono](https://github.com/chronotope/chrono) |
| `crc32fast` | 1.5.2 | MIT OR Apache-2.0 | [srijs/rust-crc32fast](https://github.com/srijs/rust-crc32fast) |
| `data-url` | 0.3.2 | MIT OR Apache-2.0 | [servo/rust-url](https://github.com/servo/rust-url) |
| `equivalent` | 1.0.3 | Apache-2.0 OR MIT | [indexmap-rs/equivalent](https://github.com/indexmap-rs/equivalent) |
| `fdeflate` | 0.3.7 | MIT OR Apache-2.0 | [image-rs/fdeflate](https://github.com/image-rs/fdeflate) |
| `flate2` | 1.1.10 | MIT OR Apache-2.0 | [rust-lang/flate2-rs](https://github.com/rust-lang/flate2-rs) |
| `float-cmp` | 0.9.0 | MIT | [mikedilger/float-cmp](https://github.com/mikedilger/float-cmp) |
| `font-types` | 0.10.1 | MIT OR Apache-2.0 | [googlefonts/fontations](https://github.com/googlefonts/fontations) |
| `font-types` | 0.12.7 | MIT OR Apache-2.0 | [googlefonts/fontations](https://github.com/googlefonts/fontations) |
| `fontdb` | 0.24.0 | MIT | [RazrFalcon/fontdb](https://github.com/RazrFalcon/fontdb) |
| `harfrust` | 0.12.0 | MIT | [harfbuzz/harfrust](https://github.com/harfbuzz/harfrust) |
| `hashbrown` | 0.17.1 | MIT OR Apache-2.0 | [rust-lang/hashbrown](https://github.com/rust-lang/hashbrown) |
| `imagesize` | 0.15.0 | MIT | [Roughsketch/imagesize](https://github.com/Roughsketch/imagesize) |
| `indexmap` | 2.14.2 | Apache-2.0 OR MIT | [indexmap-rs/indexmap](https://github.com/indexmap-rs/indexmap) |
| `itoa` | 1.0.18 | MIT OR Apache-2.0 | [dtolnay/itoa](https://github.com/dtolnay/itoa) |
| `json5` | 1.3.2 | MIT | [callum-oakley/json5-rs](https://github.com/callum-oakley/json5-rs) |
| `kurbo` | 0.13.1 | Apache-2.0 OR MIT | [linebender/kurbo](https://github.com/linebender/kurbo) |
| `latex-rust` | 3.0.1 | MIT OR Apache-2.0 | [jscarr64/latex-rust](https://github.com/jscarr64/latex-rust) |
| `layout-rs` | 0.1.3 | MIT | [nadavrot/layout](https://github.com/nadavrot/layout) |
| `log` | 0.4.34 | MIT OR Apache-2.0 | [rust-lang/log](https://github.com/rust-lang/log) |
| `memchr` | 2.8.3 | Unlicense OR MIT | [BurntSushi/memchr](https://github.com/BurntSushi/memchr) |
| `memmap2` | 0.9.11 | MIT OR Apache-2.0 | [RazrFalcon/memmap2-rs](https://github.com/RazrFalcon/memmap2-rs) |
| `miniz_oxide` | 0.8.9 | MIT OR Zlib OR Apache-2.0 | [Frommi/miniz_oxide](https://github.com/Frommi/miniz_oxide/tree/master/miniz_oxide) |
| `miniz_oxide` | 0.9.1 | MIT OR Zlib OR Apache-2.0 | [Frommi/miniz_oxide](https://github.com/Frommi/miniz_oxide/tree/master/miniz_oxide) |
| `num-traits` | 0.2.19 | MIT OR Apache-2.0 | [rust-num/num-traits](https://github.com/rust-num/num-traits) |
| `once_cell` | 1.21.4 | MIT OR Apache-2.0 | [matklad/once_cell](https://github.com/matklad/once_cell) |
| `pico-args` | 0.5.0 | MIT | [RazrFalcon/pico-args](https://github.com/RazrFalcon/pico-args) |
| `png` | 0.18.1 | MIT OR Apache-2.0 | [image-rs/image-png](https://github.com/image-rs/image-png) |
| `polycool` | 0.4.0 | MIT OR Apache-2.0 | [linebender/kurbo](https://github.com/linebender/kurbo) |
| `read-fonts` | 0.36.0 | MIT OR Apache-2.0 | [googlefonts/fontations](https://github.com/googlefonts/fontations) |
| `read-fonts` | 0.41.0 | MIT OR Apache-2.0 | [googlefonts/fontations](https://github.com/googlefonts/fontations) |
| `resvg` | 0.48.1 | Apache-2.0 OR MIT | [linebender/resvg](https://github.com/linebender/resvg) |
| `rgb` | 0.8.53 | MIT | [kornelski/rust-rgb](https://github.com/kornelski/rust-rgb) |
| `roxmltree` | 0.21.1 | MIT OR Apache-2.0 | [RazrFalcon/roxmltree](https://github.com/RazrFalcon/roxmltree) |
| `ryu` | 1.0.23 | Apache-2.0 OR BSL-1.0 | [dtolnay/ryu](https://github.com/dtolnay/ryu) |
| `serde` | 1.0.229 | MIT OR Apache-2.0 | [serde-rs/serde](https://github.com/serde-rs/serde) |
| `serde_core` | 1.0.229 | MIT OR Apache-2.0 | [serde-rs/serde](https://github.com/serde-rs/serde) |
| `serde_json` | 1.0.154 | MIT OR Apache-2.0 | [serde-rs/json](https://github.com/serde-rs/json) |
| `serde_yaml_ng` | 0.10.0 | MIT | [acatton/serde-yaml-ng](https://github.com/acatton/serde-yaml-ng) |
| `simd-adler32` | 0.3.10 | MIT | [mcountryman/simd-adler32](https://github.com/mcountryman/simd-adler32) |
| `simplecss` | 0.2.2 | Apache-2.0 OR MIT | [linebender/simplecss](https://github.com/linebender/simplecss) |
| `siphasher` | 1.0.4 | MIT OR Apache-2.0 | [jedisct1/rust-siphash](https://github.com/jedisct1/rust-siphash) |
| `skrifa` | 0.39.0 | MIT OR Apache-2.0 | [googlefonts/fontations](https://github.com/googlefonts/fontations) |
| `skrifa` | 0.44.0 | MIT OR Apache-2.0 | [googlefonts/fontations](https://github.com/googlefonts/fontations) |
| `slotmap` | 1.1.1 | Zlib | [orlp/slotmap](https://github.com/orlp/slotmap) |
| `smallvec` | 1.16.3 | MIT OR Apache-2.0 | [servo/rust-smallvec](https://github.com/servo/rust-smallvec) |
| `strict-num` | 0.1.1 | MIT | [RazrFalcon/strict-num](https://github.com/RazrFalcon/strict-num) |
| `svgtypes` | 0.16.1 | Apache-2.0 OR MIT | [linebender/svgtypes](https://github.com/linebender/svgtypes) |
| `tiny-skia` | 0.12.0 | BSD-3-Clause | [linebender/tiny-skia](https://github.com/linebender/tiny-skia) |
| `tiny-skia-path` | 0.12.0 | BSD-3-Clause | [linebender/tiny-skia](https://github.com/linebender/tiny-skia/tree/master/path) |
| `tinyvec` | 1.13.3 | Zlib OR Apache-2.0 OR MIT | [Lokathor/tinyvec](https://github.com/Lokathor/tinyvec) |
| `ucd-trie` | 0.1.7 | MIT OR Apache-2.0 | [BurntSushi/ucd-generate](https://github.com/BurntSushi/ucd-generate) |
| `unicode-bidi` | 0.3.18 | MIT OR Apache-2.0 | [servo/unicode-bidi](https://github.com/servo/unicode-bidi) |
| `unicode-script` | 0.5.8 | MIT OR Apache-2.0 | [unicode-rs/unicode-script](https://github.com/unicode-rs/unicode-script) |
| `unicode-vo` | 0.1.0 | MIT OR Apache-2.0 | [RazrFalcon/unicode-vo](https://github.com/RazrFalcon/unicode-vo) |
| `unsafe-libyaml` | 0.2.11 | MIT | [dtolnay/unsafe-libyaml](https://github.com/dtolnay/unsafe-libyaml) |
| `usvg` | 0.48.1 | Apache-2.0 OR MIT | [linebender/resvg](https://github.com/linebender/resvg) |
| `xmlwriter` | 0.1.0 | MIT | [RazrFalcon/xmlwriter](https://github.com/RazrFalcon/xmlwriter) |
| `zmij` | 1.0.23 | MIT | [dtolnay/zmij](https://github.com/dtolnay/zmij) |
| Rust standard library | | MIT OR Apache-2.0 | [rust-lang/rust](https://github.com/rust-lang/rust) |

Where a package offers several licenses, it is used under the one it is listed under here.

MIT License (terms included above):

- `adler2`: Copyright (C) Jonas Schievink <jonasschievink@gmail.com>.
- `arrayvec`: Copyright (c) Ulrik Sverdrup "bluss" 2015-2023.
- `base64`: Copyright (c) 2025 Alice Maz, Marshall Pierce.
- `bitflags`, `log`, `num-traits`: Copyright (c) 2014 The Rust Project Developers.
- `bytemuck`: Copyright (c) 2019 Daniel "Lokathor" Gee.
- `cfg-if`: Copyright (c) 2014 Alex Crichton.
- `chrono`: Copyright (c) 2014, Kang Seonghoon.
- `crc32fast`: Copyright (c) 2018 Sam Rijs, Alex Crichton and contributors.
- `data-url`: Copyright (c) 2013-2025 The rust-url developers.
- `equivalent`: Copyright (c) 2016--2023.
- `fdeflate`: no copyright line in its license; authors: The image-rs Developers.
- `flate2`: Copyright (c) 2014-2026 Alex Crichton.
- `float-cmp`: Copyright (c) 2014-2020 Optimal Computing (NZ) Ltd.
- `font-types`, `read-fonts`, `skrifa`: Copyright (c) 2019 Colin Rothfels.
- `font-types`, `read-fonts`, `skrifa`: Copyright (c) 2019 Fontations Developers.
- `fontdb`: Copyright (c) 2020 Yevhenii Reizner.
- `harfrust`: Copyright (c) HarfBuzz developers; Copyright (c) 2020 Yevhenii Reizner.
- `hashbrown`: Copyright (c) 2016 Amanieu d'Antras.
- `imagesize`: Copyright (c) 2017 Maiddog.
- `indexmap`: Copyright (c) 2016--2017.
- `itoa`, `unsafe-libyaml`, `zmij`: no copyright line in its license; authors: David Tolnay <dtolnay@gmail.com>.
- `json5`: Copyright (c) 2025 Callum Oakley.
- `kurbo`, `polycool`: Copyright (c) 2018 Raph Levien.
- `latex-rust`: Copyright (c) 2026 Jeffrey S Carr.
- `layout-rs`: Copyright (c) Nadav Rotem.
- `memchr`, `ucd-trie`: Copyright (c) 2015 Andrew Gallant.
- `memmap2`: Copyright (c) 2020 Yevhenii Reizner; Copyright (c) 2015 Dan Burkert.
- `miniz_oxide`: Copyright 2013-2014 RAD Game Tools and Valve Software; Copyright 2010-2014 Rich Geldreich and Tenacious Software LLC; Copyright (c) 2017 Frommi; Copyright (c) 2017-2024 oyvindln.
- `once_cell`: no copyright line in its license; authors: Aleksey Kladov <aleksey.kladov@gmail.com>.
- `pico-args`: Copyright (c) 2019 Yevhenii Reizner.
- `png`: Copyright (c) 2015 nwin.
- `resvg`, `usvg`: Copyright 2017 the Resvg Authors.
- `rgb`: Copyright (c) 2019 Kornel.
- `roxmltree`, `svgtypes`: Copyright (c) 2018 Yevhenii Reizner.
- `serde`, `serde_core`: no copyright line in its license; authors: Erick Tryzelaar <erick.tryzelaar@gmail.com>, David Tolnay <dtolnay@gmail.com>.
- `serde_json`: no copyright line in its license and no authors listed.
- `serde_yaml_ng`: Copyright 2024 Antoine Catton; Copyright 2016-2024 David Tolnay.
- `simd-adler32`: Copyright (c) [2021] [Marvin Countryman].
- `simplecss`, `unicode-vo`: Copyright (c) 2018 Reizner Evgeniy.
- `siphasher`: Copyright 2012-2016 The Rust Project Developers; Copyright 2016-2026 Frank Denis.
- `smallvec`: Copyright (c) 2018 The Servo Project Developers.
- `strict-num`: Copyright (c) 2022 Yevhenii Reizner.
- `unicode-bidi`: Copyright (c) 2015 The Rust Project Developers; copyright 2015, The Servo Project Developers.
- `unicode-script`: Copyright (c) 2019 Manish Goregaokar.
- `xmlwriter`: Copyright (c) 2019 Reizner Evgeniy.
- Rust standard library: Copyright (c) The Rust Project Contributors.

Apache License 2.0 (terms included above; no NOTICE file):

- `ryu`: no copyright line in its license; authors: David Tolnay <dtolnay@gmail.com>.

Zlib License (same terms as crabmaid):

- `slotmap`: Copyright (c) 2021 Orson Peters <orsonpeters@gmail.com>.
- `tinyvec`: Copyright (c) 2019 Daniel "Lokathor" Gee.

BSD 3-Clause License:

- `tiny-skia`, `tiny-skia-path`: Copyright (c) 2011 Google Inc. All rights reserved; Copyright (c) 2020 Yevhenii Reizner All rights reserved.

Redistribution and use in source and binary forms, with or without
modification, are permitted provided that the following conditions are
met:

  * Redistributions of source code must retain the above copyright
    notice, this list of conditions and the following disclaimer.

  * Redistributions in binary form must reproduce the above copyright
    notice, this list of conditions and the following disclaimer in
    the documentation and/or other materials provided with the
    distribution.

  * Neither the name of the copyright holder nor the names of its
    contributors may be used to endorse or promote products derived
    from this software without specific prior written permission.

THIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS AND CONTRIBUTORS
"AS IS" AND ANY EXPRESS OR IMPLIED WARRANTIES, INCLUDING, BUT NOT
LIMITED TO, THE IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS FOR
A PARTICULAR PURPOSE ARE DISCLAIMED. IN NO EVENT SHALL THE COPYRIGHT
OWNER OR CONTRIBUTORS BE LIABLE FOR ANY DIRECT, INDIRECT, INCIDENTAL,
SPECIAL, EXEMPLARY, OR CONSEQUENTIAL DAMAGES (INCLUDING, BUT NOT
LIMITED TO, PROCUREMENT OF SUBSTITUTE GOODS OR SERVICES; LOSS OF USE,
DATA, OR PROFITS; OR BUSINESS INTERRUPTION) HOWEVER CAUSED AND ON ANY
THEORY OF LIABILITY, WHETHER IN CONTRACT, STRICT LIABILITY, OR TORT
(INCLUDING NEGLIGENCE OR OTHERWISE) ARISING IN ANY WAY OUT OF THE USE
OF THIS SOFTWARE, EVEN IF ADVISED OF THE POSSIBILITY OF SUCH DAMAGE.

BSD 2-Clause License:

- `arrayref`: Copyright (c) 2015 David Roundy <roundyd@physics.oregonstate.edu>.

Redistribution and use in source and binary forms, with or without
modification, are permitted provided that the following conditions are
met:

1. Redistributions of source code must retain the above copyright
   notice, this list of conditions and the following disclaimer.

2. Redistributions in binary form must reproduce the above copyright
   notice, this list of conditions and the following disclaimer in the
   documentation and/or other materials provided with the
   distribution.

THIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS AND CONTRIBUTORS
"AS IS" AND ANY EXPRESS OR IMPLIED WARRANTIES, INCLUDING, BUT NOT
LIMITED TO, THE IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS FOR
A PARTICULAR PURPOSE ARE DISCLAIMED. IN NO EVENT SHALL THE COPYRIGHT
HOLDER OR CONTRIBUTORS BE LIABLE FOR ANY DIRECT, INDIRECT, INCIDENTAL,
SPECIAL, EXEMPLARY, OR CONSEQUENTIAL DAMAGES (INCLUDING, BUT NOT
LIMITED TO, PROCUREMENT OF SUBSTITUTE GOODS OR SERVICES; LOSS OF USE,
DATA, OR PROFITS; OR BUSINESS INTERRUPTION) HOWEVER CAUSED AND ON ANY
THEORY OF LIABILITY, WHETHER IN CONTRACT, STRICT LIABILITY, OR TORT
(INCLUDING NEGLIGENCE OR OTHERWISE) ARISING IN ANY WAY OUT OF THE USE
OF THIS SOFTWARE, EVEN IF ADVISED OF THE POSSIBILITY OF SUCH DAMAGE.

### Notice of latex-rust

```text
LaTeX-Rust
Copyright 2026 Jeffrey S Carr

Licensed under MIT OR Apache-2.0.

This product embeds STIX Two Math (version 2.13), licensed under the
SIL Open Font License 1.1. See fonts/stix-two-math/OFL.txt.

STIX Fonts is a trademark of The Institute of Electrical and
Electronics Engineers, Inc.

This product includes a modified copy of the dvips color names
(dvipsnam.def), taken from the `%<*dvipsnames>` section of drivers.dtx
in the LaTeX graphics bundle.

Copyright 1994 David Carlisle and Sebastian Rahtz
Copyright 1995-1999 David Carlisle
Copyright 2000-2026 The LaTeX Project

That material is licensed under the LaTeX Project Public License,
version 1.3c or any later version. The latest version of the license
is at https://www.latex-project.org/lppl.txt and version 1.3c or later
is part of all distributions of LaTeX version 2008 or later.

data/dvipsnames.tsv is the modified file. It is clearly marked as
changed in its own header: the definitions were rewritten as a
tab-separated table and the rows were re-sorted alphabetically by
name. Upstream dvipsnam.def keeps the dvips color-wheel order. The
CMYK numbers, including TealBlue (0.86, 0, 0.34, 0.02), match
drivers.dtx. The file is named dvipsnames.tsv so it is not a drop-in
replacement for dvipsnam.def under LaTeX. The original authors and
The LaTeX Project do not maintain or support this file.

A complete unmodified copy of the graphics bundle, including
drivers.dtx, is available from
https://github.com/latex3/latex2e/tree/develop/required/graphics
(CTAN: macros/latex/required/graphics).

The MIT and Apache-2.0 terms apply to the Rust source. They do not
relicense data/dvipsnames.tsv or the STIX font. Anyone who distributes
the color table must keep the header in data/dvipsnames.tsv and this
notice, so the file stays identified as a modified work and a recipient
can still obtain the original graphics bundle.
```

### Fonts in crabmaid

The module embeds Liberation Sans and STIX Two Math, both under the SIL Open Font
License 1.1.

Liberation Sans:

```text
Digitized data copyright (c) 2010 Google Corporation
	with Reserved Font Arimo, Tinos and Cousine.
Copyright (c) 2012 Red Hat, Inc.
	with Reserved Font Name Liberation.

This Font Software is licensed under the SIL Open Font License,
Version 1.1.

This license is copied below, and is also available with a FAQ at:
http://scripts.sil.org/OFL

SIL OPEN FONT LICENSE Version 1.1 - 26 February 2007

PREAMBLE The goals of the Open Font License (OFL) are to stimulate
worldwide development of collaborative font projects, to support the font
creation efforts of academic and linguistic communities, and to provide
a free and open framework in which fonts may be shared and improved in
partnership with others.

The OFL allows the licensed fonts to be used, studied, modified and
redistributed freely as long as they are not sold by themselves.
The fonts, including any derivative works, can be bundled, embedded,
redistributed and/or sold with any software provided that any reserved
names are not used by derivative works.  The fonts and derivatives,
however, cannot be released under any other type of license.  The
requirement for fonts to remain under this license does not apply to
any document created using the fonts or their derivatives.

 

DEFINITIONS
"Font Software" refers to the set of files released by the Copyright
Holder(s) under this license and clearly marked as such.
This may include source files, build scripts and documentation.

"Reserved Font Name" refers to any names specified as such after the
copyright statement(s).

"Original Version" refers to the collection of Font Software components
as distributed by the Copyright Holder(s).

"Modified Version" refers to any derivative made by adding to, deleting,
or substituting ? in part or in whole ?
any of the components of the Original Version, by changing formats or
by porting the Font Software to a new environment.

"Author" refers to any designer, engineer, programmer, technical writer
or other person who contributed to the Font Software.


PERMISSION & CONDITIONS

Permission is hereby granted, free of charge, to any person obtaining a
copy of the Font Software, to use, study, copy, merge, embed, modify,
redistribute, and sell modified and unmodified copies of the Font
Software, subject to the following conditions:

1) Neither the Font Software nor any of its individual components,in
   Original or Modified Versions, may be sold by itself.

2) Original or Modified Versions of the Font Software may be bundled,
   redistributed and/or sold with any software, provided that each copy
   contains the above copyright notice and this license. These can be
   included either as stand-alone text files, human-readable headers or
   in the appropriate machine-readable metadata fields within text or
   binary files as long as those fields can be easily viewed by the user.

3) No Modified Version of the Font Software may use the Reserved Font
   Name(s) unless explicit written permission is granted by the
   corresponding Copyright Holder. This restriction only applies to the
   primary font name as presented to the users.

4) The name(s) of the Copyright Holder(s) or the Author(s) of the Font
   Software shall not be used to promote, endorse or advertise any
   Modified Version, except to acknowledge the contribution(s) of the
   Copyright Holder(s) and the Author(s) or with their explicit written
   permission.

5) The Font Software, modified or unmodified, in part or in whole, must
   be distributed entirely under this license, and must not be distributed
   under any other license. The requirement for fonts to remain under
   this license does not apply to any document created using the Font
   Software.


 
TERMINATION
This license becomes null and void if any of the above conditions are not met.

 

DISCLAIMER
THE FONT SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND,
EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO ANY WARRANTIES OF
MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT
OF COPYRIGHT, PATENT, TRADEMARK, OR OTHER RIGHT.  IN NO EVENT SHALL THE
COPYRIGHT HOLDER BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY,
INCLUDING ANY GENERAL, SPECIAL, INDIRECT, INCIDENTAL, OR CONSEQUENTIAL
DAMAGES, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING
FROM, OUT OF THE USE OR INABILITY TO USE THE FONT SOFTWARE OR FROM OTHER
DEALINGS IN THE FONT SOFTWARE.
```

STIX Two Math:

```text
Copyright 2001-2021 The STIX Fonts Project Authors (https://github.com/stipub/stixfonts)

STIX Fonts™ is a trademark of The Institute of Electrical and
Electronics Engineers, Inc.

Portions copyright © 1998–2003 by MicroPress, Inc.
(www.micropress-inc.com), with Reserved Font Name TM Math.
To obtain additional mathematical fonts, please contact
    MicroPress, Inc.,
    68-30 Harrow Street,
    Forest Hills, NY 11375,
    USA
    Phone: (718) 575-1816.  

Portions copyright © 1990 by Elsevier, Inc.  

Portions copyright © 2010, 2012, 2014 Adobe Systems Incorporated.

This Font Software is licensed under the SIL Open Font License, Version 1.1.
This license is copied below, and is also available with a FAQ at:
http://scripts.sil.org/OFL

-----------------------------------------------------------
SIL OPEN FONT LICENSE Version 1.1 - 26 February 2007
-----------------------------------------------------------

PREAMBLE
The goals of the Open Font License (OFL) are to stimulate worldwide
development of collaborative font projects, to support the font creation
efforts of academic and linguistic communities, and to provide a free and
open framework in which fonts may be shared and improved in partnership
with others.

The OFL allows the licensed fonts to be used, studied, modified and
redistributed freely as long as they are not sold by themselves. The
fonts, including any derivative works, can be bundled, embedded, 
redistributed and/or sold with any software provided that any reserved
names are not used by derivative works. The fonts and derivatives,
however, cannot be released under any other type of license. The
requirement for fonts to remain under this license does not apply
to any document created using the fonts or their derivatives.

DEFINITIONS
"Font Software" refers to the set of files released by the Copyright
Holder(s) under this license and clearly marked as such. This may
include source files, build scripts and documentation.

"Reserved Font Name" refers to any names specified as such after the
copyright statement(s).

"Original Version" refers to the collection of Font Software components as
distributed by the Copyright Holder(s).

"Modified Version" refers to any derivative made by adding to, deleting,
or substituting -- in part or in whole -- any of the components of the
Original Version, by changing formats or by porting the Font Software to a
new environment.

"Author" refers to any designer, engineer, programmer, technical
writer or other person who contributed to the Font Software.

PERMISSION & CONDITIONS
Permission is hereby granted, free of charge, to any person obtaining
a copy of the Font Software, to use, study, copy, merge, embed, modify,
redistribute, and sell modified and unmodified copies of the Font
Software, subject to the following conditions:

1) Neither the Font Software nor any of its individual components,
in Original or Modified Versions, may be sold by itself.

2) Original or Modified Versions of the Font Software may be bundled,
redistributed and/or sold with any software, provided that each copy
contains the above copyright notice and this license. These can be
included either as stand-alone text files, human-readable headers or
in the appropriate machine-readable metadata fields within text or
binary files as long as those fields can be easily viewed by the user.

3) No Modified Version of the Font Software may use the Reserved Font
Name(s) unless explicit written permission is granted by the corresponding
Copyright Holder. This restriction only applies to the primary font name as
presented to the users.

4) The name(s) of the Copyright Holder(s) or the Author(s) of the Font
Software shall not be used to promote, endorse or advertise any
Modified Version, except to acknowledge the contribution(s) of the
Copyright Holder(s) and the Author(s) or with their explicit written
permission.

5) The Font Software, modified or unmodified, in part or in whole,
must be distributed entirely under this license, and must not be
distributed under any other license. The requirement for fonts to
remain under this license does not apply to any document created
using the Font Software.

TERMINATION
This license becomes null and void if any of the above conditions are
not met.

DISCLAIMER
THE FONT SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND,
EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO ANY WARRANTIES OF
MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT
OF COPYRIGHT, PATENT, TRADEMARK, OR OTHER RIGHT. IN NO EVENT SHALL THE
COPYRIGHT HOLDER BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY,
INCLUDING ANY GENERAL, SPECIAL, INDIRECT, INCIDENTAL, OR CONSEQUENTIAL
DAMAGES, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING
FROM, OUT OF THE USE OR INABILITY TO USE THE FONT SOFTWARE OR FROM
OTHER DEALINGS IN THE FONT SOFTWARE.
```
