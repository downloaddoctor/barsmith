import { Expr, FnStmt, ForStmt, Program, Stmt } from './ast'
import { CANDLE_FIELDS, MATH_BUILTINS, METHOD_NAMESPACES, TA_BUILTINS } from './builtins'
import { type Op, SERIES_NAMES, FIELD_NS, BARSTATE_NAMES, type Instruction } from './bytecode'

export * from './bytecode'

export function compile(program: Program): Instruction[] {
  const code: Instruction[] = []
  const emit = (op: Op, arg?: number | string | boolean) => code.push({ op, arg })
  // User functions: addr is -1 until the body is compiled; forward calls are patched at the end.
  const fns = new Map<string, { argc: number; addr: number }>()
  const fnMeta = new Map<string, FnStmt>()
  const pending: Array<{ idx: number; name: string }> = []
  let inFn = false
  let taSites = 0
  const inputNames = new Map<string, number>()
  const constStrings = new Map<string, string>()
  for (const s of program.body) {
    if (s.kind === 'var' && s.init && s.init.kind === 'string')
      constStrings.set(s.name, s.init.value)
    else if (s.kind === 'assign' && s.expr.kind === 'string') constStrings.set(s.name, s.expr.value)
  }
  const strOf = (x?: Expr): string => {
    const v = !x
      ? ''
      : x.kind === 'string'
        ? x.value
        : x.kind === 'ident'
          ? (constStrings.get(x.name) ?? '')
          : ''
    return v.split('|').join(' ')
  }
  const INPUT_ORDER: Record<string, string[]> = {
    bool: ['defval', 'title', 'tooltip', 'inline', 'group'],
    int: ['defval', 'title', 'minval', 'maxval', 'step', 'tooltip', 'inline', 'group'],
    float: ['defval', 'title', 'minval', 'maxval', 'step', 'tooltip', 'inline', 'group'],
    color: ['defval', 'title', 'tooltip', 'inline', 'group'],
    enum: ['defval', 'title', 'options', 'tooltip', 'inline', 'group'],
    time: ['defval', 'title', 'tooltip', 'inline', 'group']
  }
  // variable name that receives each input call, so active=<var> can point at another input
  const callVar = new Map<Expr, string>()
  for (const s of program.body) {
    if (s.kind === 'var' && s.init && s.init.kind === 'call') callVar.set(s.init, s.name)
    else if (s.kind === 'assign' && s.expr.kind === 'call') callVar.set(s.expr, s.name)
  }
  const varKey = new Map<string, string>()
  const noteKey = (e: Expr, key: string) => {
    const vn = callVar.get(e)
    if (vn) varKey.set(vn, key)
  }
  const metaOf = (
    e: { args: Expr[]; named?: Record<string, Expr> },
    kind: string,
    positional = true
  ) => {
    const order = INPUT_ORDER[kind] ?? []
    const g = (n: string): Expr | undefined =>
      e.named?.[n] ?? (positional ? e.args[order.indexOf(n)] : undefined)
    const num = (x?: Expr): string => (x && x.kind === 'number' ? String(x.value) : '')
    let active = ''
    const a = e.named?.active
    if (a && a.kind === 'ident') active = a.name === 'false' ? 'false' : (varKey.get(a.name) ?? '')
    else if (a && a.kind === 'number' && !a.value) active = 'false'
    return {
      group: strOf(g('group')),
      inline: strOf(g('inline')),
      tooltip: strOf(g('tooltip')),
      min: num(g('minval')),
      max: num(g('maxval')),
      step: num(g('step')),
      active
    }
  }
  let plotSites = 0
  const plotHandles = new Map<string, number>()
  const COLORS: Record<string, string> = {
    'color.red': '#f23645',
    'color.green': '#089981',
    'color.blue': '#2962ff',
    'color.orange': '#ff9800',
    'color.yellow': '#f5c542',
    'color.purple': '#9c27b0',
    'color.white': '#ffffff',
    'color.gray': '#787b86',
    'color.aqua': '#00bcd4',
    'color.fuchsia': '#ff00ff',
    'color.lime': '#00e676',
    'color.teal': '#008080',
    'color.maroon': '#800000',
    'color.black': '#000000',
    'color.silver': '#b2b5be',
    'color.navy': '#311b92',
    'color.olive': '#808000'
  }
  const DISPLAY: Record<string, number> = {
    'display.none': 0,
    'display.pane': 1,
    'display.data_window': 2,
    'display.price_scale': 4,
    'display.status_line': 8,
    'display.all': 15
  }
  // Pine size.* → pixel half-extent for plotshape/plotchar markers (default 5 ≈ normal).
  const SIZE_PX: Record<string, number> = {
    'size.tiny': 3,
    'size.small': 4,
    'size.normal': 5,
    'size.large': 7,
    'size.huge': 9
  }
  const hexOf = (c: string): string => COLORS[c] ?? c
  const withAlpha = (hex: string, transp: number): string => {
    const h = hex.slice(0, 7)
    const a = Math.round((1 - Math.min(100, Math.max(0, transp)) / 100) * 255)
    return h + a.toString(16).padStart(2, '0')
  }
  const PALETTE = ['#2962ff', '#f23645', '#089981', '#f5c542', '#9c27b0', '#ff9800']
  const enumConsts = new Set<string>()

  const compileExpr = (e: Expr): void => {
    switch (e.kind) {
      case 'number':
        emit('PUSH', e.value)
        break
      case 'string':
        emit('PUSH', e.value)
        break
      case 'member':
        compileExpr(e.target)
        emit('GETF', e.field)
        break
      case 'ident':
        if (SERIES_NAMES.includes(e.name)) {
          emit('PUSH', 0)
          emit('SER', e.name)
        } else if (BARSTATE_NAMES.includes(e.name)) {
          emit('BSTATE', e.name)
        } else if (e.name === 'strategy.long' || e.name === 'strategy.short') {
          emit('PUSH', e.name === 'strategy.long' ? 1 : -1)
        } else if (e.name === 'syminfo.mintick') {
          emit('BSTATE', 'syminfo.mintick')
        } else if (e.name === 'syminfo.ticker' || e.name === 'syminfo.tickerid') {
          emit('BSTATE', e.name)
        } else if (/^timeframe\.(isintraday|isdaily|period)$/.test(e.name)) {
          emit('BSTATE', e.name)
        } else if (enumConsts.has(e.name)) {
          emit('LOAD', e.name)
        } else if (e.name === 'timenow') {
          emit('BSTATE', 'timenow')
        } else if (e.name === 'na') {
          emit('PUSH', NaN)
        } else if (e.name in COLORS) {
          emit('PUSH', COLORS[e.name])
        } else if (e.name in DISPLAY) {
          emit('PUSH', DISPLAY[e.name])
        } else if (
          /^(size|yloc|xloc|label|line|box|extend|location|shape|text|font|position|alert|order)\./.test(
            e.name
          )
        ) {
          emit('PUSH', e.name)
        } else if (e.name.includes('.') && !FIELD_NS.test(e.name)) {
          const parts = e.name.split('.')
          emit('LOAD', parts[0])
          for (const f of parts.slice(1)) emit('GETF', f)
        } else {
          emit('LOAD', e.name)
        }
        break
      case 'call':
        {
          // Method-call sugar: arr.reverse() -> array.reverse(arr)
          const mm = /^([A-Za-z_][A-Za-z0-9_]*)\.([A-Za-z]+)$/.exec(e.callee)
          if (
            mm &&
            !METHOD_NAMESPACES.has(mm[1]) &&
            !enumConsts.has(e.callee) &&
            'array.' + mm[2] in MATH_BUILTINS
          ) {
            compileExpr({
              kind: 'call',
              callee: 'array.' + mm[2],
              args: [{ kind: 'ident', name: mm[1] }, ...e.args],
              named: e.named
            })
            break
          }
        }
        if (e.callee === 'log') {
          // log(...) is variadic: push every argument, then emit a single
          // LOGN that pops them all and joins them into one output line.
          e.args.forEach(compileExpr)
          emit('LOGN', e.args.length)
          break
        }
        if (e.callee === 'bars') {
          if (e.args.length !== 0) {
            throw new Error('bars() takes no arguments')
          }
          emit('BARS')
          break
        }
        if (e.callee === 'fill') {
          const fa = e.args[0]
          const fb = e.args[1]
          if (e.args.length < 2 || fa.kind !== 'ident' || fb.kind !== 'ident') {
            throw new Error('fill(h1, h2, ...) takes two plot handles')
          }
          const sa = plotHandles.get(fa.name)
          const sb = plotHandles.get(fb.name)
          if (sa === undefined || sb === undefined) {
            throw new Error('fill() arguments must be handles from earlier plot() calls')
          }
          const fc = e.named?.color
          let fcol = '#2962ff33'
          if (fc && fc.kind === 'ident' && COLORS[fc.name]) fcol = withAlpha(COLORS[fc.name], 80)
          else if (fc && fc.kind === 'string') fcol = fc.value
          else if (fc && fc.kind === 'call' && fc.callee === 'color.new' && fc.args.length === 2) {
            const b0 = fc.args[0]
            const t0 = fc.args[1]
            const base =
              b0.kind === 'ident' ? COLORS[b0.name] : b0.kind === 'string' ? b0.value : ''
            if (base && t0.kind === 'number') fcol = withAlpha(base, t0.value)
          }
          const fd = e.named?.display
          const fdyn = (!!fc && fcol === '#2962ff33') || !!fd
          if (fdyn) {
            if (fc && fcol === '#2962ff33') compileExpr(fc)
            else emit('PUSH', fcol)
            if (fd) compileExpr(fd)
            else emit('PUSH', 15)
            emit('FILL', `${sa}|${sb}|${fcol}|dyn`)
          } else {
            emit('FILL', `${sa}|${sb}|${fcol}`)
          }
          emit('PUSH', 0)
          break
        }
        if (e.callee.endsWith('.new') && types.has(e.callee.slice(0, -4))) {
          const tf = types.get(e.callee.slice(0, -4))!
          tf.forEach((f, i) => {
            if (i < e.args.length) compileExpr(e.args[i])
            else if (f.init) compileExpr(f.init)
            else emit('PUSH', NaN)
          })
          emit('NEWOBJ', tf.map((f) => f.name).join(','))
          break
        }
        if (e.callee === 'chart.point.from_index') {
          if (e.args.length !== 2) throw new Error('chart.point.from_index(x, y) takes 2 arguments')
          e.args.forEach(compileExpr)
          emit('NEWOBJ', 'x,y')
          break
        }
        if (e.callee === 'polyline.new') {
          const order = ['points', 'curved', 'closed', 'xloc', 'line_color', 'fill_color']
          const keep = ['points', 'closed', 'line_color', 'fill_color']
          const given: Record<string, Expr> = {}
          e.args.forEach((a, i) => {
            if (i < order.length) given[order[i]] = a
          })
          for (const [k, v] of Object.entries(e.named ?? {})) given[k] = v
          for (const f of keep) {
            const g = given[f]
            if (g) compileExpr(g)
            else emit('PUSH', NaN)
          }
          emit('DRAW', `polyline|${keep.join(',')}`)
          break
        }
        if (e.callee === 'label.new') {
          const order = ['x', 'y', 'text', 'xloc', 'yloc', 'color', 'style', 'textcolor', 'size']
          const keep = ['x', 'y', 'text', 'color', 'textcolor', 'style', 'yloc', 'size', 'xloc']
          const given: Record<string, Expr> = {}
          e.args.forEach((a, i) => {
            if (i < order.length) given[order[i]] = a
          })
          for (const [k, v] of Object.entries(e.named ?? {})) given[k] = v
          for (const f of keep) {
            const g = given[f]
            if (g) {
              if ((f === 'style' || f === 'yloc' || f === 'xloc') && g.kind === 'ident')
                emit('PUSH', g.name)
              else compileExpr(g)
            } else emit('PUSH', f === 'text' ? '' : NaN)
          }
          emit('DRAW', `label|${keep.join(',')}`)
          break
        }
        if (e.callee === 'box.new' || e.callee === 'line.new') {
          const isBox = e.callee === 'box.new'
          const order = isBox
            ? [
                'left',
                'top',
                'right',
                'bottom',
                'border_color',
                'border_width',
                'border_style',
                'extend',
                'xloc',
                'bgcolor',
                'text',
                'text_color',
                'text_size',
                'text_halign',
                'text_valign'
              ]
            : [
                'x1',
                'y1',
                'x2',
                'y2',
                'xloc',
                'extend',
                'color',
                'style',
                'width',
                'text',
                'text_color',
                'text_size',
                'text_halign',
                'text_valign'
              ]
          const keep = isBox
            ? [
                'left',
                'top',
                'right',
                'bottom',
                'border_color',
                'border_width',
                'border_style',
                'bgcolor',
                'text',
                'text_color',
                'text_size',
                'text_halign',
                'text_valign'
              ]
            : [
                'x1',
                'y1',
                'x2',
                'y2',
                'color',
                'width',
                'style',
                'extend',
                'text',
                'text_color',
                'text_size',
                'text_halign',
                'text_valign'
              ]
          const given: Record<string, Expr> = {}
          e.args.forEach((a, i) => {
            if (i < order.length) given[order[i]] = a
          })
          for (const [k, v] of Object.entries(e.named ?? {})) given[k] = v
          keep.push('xloc')
          for (const f of keep) {
            const g = given[f]
            if (g) {
              if (
                (f === 'xloc' ||
                  f === 'border_style' ||
                  f === 'style' ||
                  f === 'extend' ||
                  f === 'text_halign' ||
                  f === 'text_valign') &&
                g.kind === 'ident'
              )
                emit('PUSH', g.name)
              else compileExpr(g)
            } else emit('PUSH', f === 'text' ? '' : NaN)
          }
          emit('DRAW', `${isBox ? 'box' : 'line'}|${keep.join(',')}`)
          break
        }
        {
          const dm = /^(draw|box|line|label|polyline)\.(?:set_(\w+)|(delete))$/.exec(e.callee)
          if (dm) {
            if (dm[3]) {
              if (e.args.length !== 1) throw new Error(`${e.callee}() takes one argument`)
              compileExpr(e.args[0])
              emit('PUSH', '')
              e.callee !== 'polyline.new' && emit('CALLN', 'draw.delete')
              break
            }
            const pair: Record<string, string> = {
              xy1: 'x1|y1',
              xy2: 'x2|y2',
              lefttop: 'left|top',
              rightbottom: 'right|bottom'
            }
            if (pair[dm[2]]) {
              if (e.args.length < 3) throw new Error(`${e.callee}() needs an object and two values`)
              compileExpr(e.args[0])
              compileExpr(e.args[1])
              compileExpr(e.args[2])
              emit('PUSH', pair[dm[2]])
              emit('CALLN', 'draw.set2')
              break
            }
            if (e.args.length < 2) throw new Error(`${e.callee}() needs an object and a value`)
            compileExpr(e.args[0])
            const sv = e.args[1]
            if (
              ['extend', 'style', 'border_style', 'text_halign', 'text_valign'].includes(dm[2]) &&
              sv.kind === 'ident'
            )
              emit('PUSH', sv.name)
            else compileExpr(sv)
            emit('PUSH', dm[2])
            emit('CALLN', 'draw.set')
            break
          }
        }
        if (e.callee === 'timeframe.in_seconds') {
          emit('BSTATE', 'timeframe.in_seconds')
          break
        }
        if (e.callee === 'array.from') {
          e.args.forEach(compileExpr)
          emit('MKARR', e.args.length)
          break
        }
        if (e.callee === 'table.new' || e.callee === 'table.cell') {
          const isNew = e.callee === 'table.new'
          const order = isNew
            ? [
                'position',
                'columns',
                'rows',
                'bgcolor',
                'frame_color',
                'frame_width',
                'border_color',
                'border_width'
              ]
            : [
                'table_id',
                'column',
                'row',
                'text',
                'width',
                'height',
                'text_color',
                'text_halign',
                'text_valign',
                'text_size',
                'bgcolor'
              ]
          const keep = isNew
            ? ['position', 'columns', 'rows', 'bgcolor', 'border_color']
            : ['table_id', 'column', 'row', 'text', 'text_color', 'text_size', 'bgcolor']
          const given: Record<string, Expr> = {}
          e.args.forEach((a, i) => {
            if (i < order.length) given[order[i]] = a
          })
          for (const [k, v] of Object.entries(e.named ?? {})) given[k] = v
          for (const f of keep) {
            const g = given[f]
            if (g) compileExpr(g)
            else emit('PUSH', f === 'text' ? '' : NaN)
          }
          if (isNew) emit('DRAW', 'table|' + keep.join(','))
          else emit('CALLN', 'table.cell')
          break
        }
        if (e.callee === 'table.clear') {
          compileExpr(e.args[0])
          emit('CALLN', 'table.clear')
          break
        }
        if (e.callee.startsWith('table.')) {
          emit('PUSH', 0)
          break
        }
        if (e.callee === 'array.new') {
          e.args.forEach(compileExpr)
          emit('PUSH', e.args.length)
          emit('CALLN', 'array.new')
          break
        }
        if (
          e.named &&
          !fns.has(e.callee) &&
          e.callee !== 'indicator' &&
          e.callee !== 'alertcondition' &&
          e.callee !== 'strategy' &&
          !e.callee.startsWith('strategy.') &&
          e.callee !== 'plotshape' &&
          e.callee !== 'plotchar' &&
          e.callee !== 'barcolor' &&
          !e.callee.startsWith('input.')
        ) {
          throw new Error(`${e.callee}() does not support named arguments yet`)
        }
        const candleField = CANDLE_FIELDS.find((f) => f === e.callee)
        if (candleField) {
          if (e.args.length !== 1) {
            throw new Error(`${e.callee}() takes exactly one index argument`)
          }
          compileExpr(e.args[0])
          emit('AT', candleField)
          break
        }
        if (e.callee === 'input.enum' || e.callee === 'input.time') {
          if (e.args.length < 1) throw new Error(e.callee + ' needs a default value')
          compileExpr(e.args[0])
          const t0 = e.args[1]
          const title = t0 && t0.kind === 'string' ? t0.value : strOf(e.named?.title)
          const kind = e.callee.slice(6)
          const base = title || kind
          const cn = (inputNames.get(kind + ':' + base) ?? 0) + 1
          inputNames.set(kind + ':' + base, cn)
          const key = cn > 1 ? base + ' #' + cn : base
          let opts = ''
          const d0 = e.args[0]
          if (kind === 'enum' && d0.kind === 'ident' && d0.name.includes('.')) {
            const prefix = d0.name.slice(0, d0.name.indexOf('.') + 1)
            opts = [...enumConsts]
              .filter((c) => c.startsWith(prefix))
              .map((c) => c.slice(prefix.length))
              .join(',')
          }
          const m = metaOf(e, kind)
          noteKey(e, key)
          emit(
            'INPUT',
            [
              kind,
              key,
              '',
              m.group,
              m.inline,
              title,
              opts,
              m.tooltip,
              m.min,
              m.max,
              m.step,
              m.active
            ].join('|')
          )
          break
        }
        if (e.callee === 'input.string') {
          if (e.args.length < 1) throw new Error(`${e.callee} needs a default value`)
          compileExpr(e.args[0])
          break
        }
        if (e.callee === 'input.color') {
          if (e.args.length < 1) throw new Error(`${e.callee} needs a default value`)
          compileExpr(e.args[0])
          const t0 = e.args[1]
          const title = t0 && t0.kind === 'string' ? t0.value : strOf(e.named?.title)
          const base = title || 'color'
          const cn = (inputNames.get(base) ?? 0) + 1
          inputNames.set(base, cn)
          const key = cn > 1 ? `${base} #${cn}` : base
          const m = metaOf(e, 'color')
          noteKey(e, key)
          emit(
            'INPUT',
            ['color', key, '', m.group, m.inline, title, '', m.tooltip, '', '', '', m.active].join(
              '|'
            )
          )
          break
        }
        if (e.callee === 'input.int' || e.callee === 'input.float' || e.callee === 'input.bool') {
          const kind = e.callee.slice(6)
          const a0 = e.args[0]
          const a1 = e.args[1]
          let name: string
          let def: number | string
          if (a0 && a0.kind === 'string' && a1 && a1.kind === 'number') {
            // SmithScript form: input.int('name', default)
            name = a0.value
            def = a1.value
          } else if (a0 && a0.kind === 'number') {
            // Pine form: input.int(default, 'Title', ...named)
            def = a0.value
            const t = e.named?.title
            name = a1 && a1.kind === 'string' ? a1.value : t && t.kind === 'string' ? t.value : kind
          } else if (a0 && a0.kind !== 'string') {
            // Non-literal default (e.g. a constant variable): evaluated at runtime, VM pops it
            compileExpr(a0)
            def = ''
            const t = e.named?.title
            name = a1 && a1.kind === 'string' ? a1.value : t && t.kind === 'string' ? t.value : kind
          } else {
            throw new Error(e.callee + " needs a default: ('name', default) or (default, 'title')")
          }
          const title0 = name.split('|').join(' ')
          if (!name) name = kind
          const n = (inputNames.get(name) ?? 0) + 1
          inputNames.set(name, n)
          if (n > 1 && !(a0 && a0.kind === 'string')) name = `${name} #${n}`
          const m = metaOf(e, kind, !(a0 && a0.kind === 'string'))
          noteKey(e, name)
          emit(
            'INPUT',
            [
              kind,
              name,
              String(def),
              m.group,
              m.inline,
              title0,
              '',
              m.tooltip,
              m.min,
              m.max,
              m.step,
              m.active
            ].join('|')
          )
          break
        }
        if (e.callee === 'color.new') {
          if (e.args.length !== 2)
            throw new Error('color.new(color, transparency) takes 2 arguments')
          const c = e.args[0]
          const t = e.args[1]
          const base =
            c.kind === 'ident' ? COLORS[c.name] : c.kind === 'string' ? c.value : undefined
          if (base !== undefined && t.kind === 'number') {
            emit('PUSH', withAlpha(base, t.value))
            break
          }
          compileExpr(c)
          compileExpr(t)
          emit('CALLN', 'color.new')
          break
        }
        if (e.callee === 'indicator') {
          // Pine-style header; overlay= flag is reported via RunResult.overlay.
          const tn = e.named?.title
          if (
            !(e.args.length >= 1 && e.args[0].kind === 'string') &&
            !(tn && tn.kind === 'string')
          ) {
            throw new Error('indicator("title") takes a title string')
          }
          const ov = e.named?.overlay
          emit(
            'META',
            ov && ov.kind === 'number' ? (ov.value ? 'overlay=1' : 'overlay=0') : 'overlay=1'
          )
          emit('PUSH', 0)
          break
        }
        if (e.callee === 'plotshape' || e.callee === 'plotchar') {
          if (e.args.length < 1) throw new Error(`${e.callee}(condition, ...) needs a condition`)
          compileExpr(e.args[0])
          const nc = e.named?.color
          const cc =
            nc && nc.kind === 'ident'
              ? (COLORS[nc.name] ?? '#f5c542')
              : nc && nc.kind === 'string'
                ? nc.value
                : '#f5c542'
          const nl = e.named?.location
          const loc = nl && nl.kind === 'ident' && /belowbar/.test(nl.name) ? 'below' : 'above'
          const ns = e.named?.style
          const shp = ns && ns.kind === 'ident' ? ns.name.replace(/^shape\./, '') : 'circle'
          // size= accepts size.* constants or an int pixel half-extent (default 5).
          const nsz = e.named?.size
          let sz: number | string = 5
          if (nsz && nsz.kind === 'ident') {
            if (nsz.name === 'size.auto') sz = 'auto'
            else if (nsz.name in SIZE_PX) sz = SIZE_PX[nsz.name]
          } else if (nsz && nsz.kind === 'number') sz = Math.max(1, Math.round(nsz.value))
          emit('SHAPE', `${cc}|${loc}|${shp}|${sz}`)
          emit('PUSH', 0)
          break
        }
        if (e.callee === 'strategy') {
          // strategy('t', commission_value=<percent per side>, slippage=<price units>,
          // volume_limit_pct=<max % of a bar's volume one entry fills per bar>)
          // Each setting is registered as an input (group 'Strategy'), so it appears in the
          // indicator's settings dialog; the strategy() argument is its default.
          const strat = (
            name: string,
            expr: Expr | undefined,
            def: number,
            min: string,
            max: string,
            step: string,
            tip: string
          ) => {
            if (expr) compileExpr(expr)
            else emit('PUSH', def)
            emit(
              'INPUT',
              ['float', name, '', 'Strategy', '', name, '', tip, min, max, step, ''].join('|')
            )
          }
          const dqt = e.named?.default_qty_type
          const pctSize = dqt && dqt.kind === 'ident' && /percent_of_equity/.test(dqt.name)
          strat(
            'Initial capital',
            e.named?.initial_capital,
            10000,
            '0',
            '',
            '100',
            'Starting account balance'
          )
          strat(
            'Order size % of equity',
            pctSize ? e.named?.default_qty_value : undefined,
            0,
            '0',
            '100',
            '1',
            'Percent of equity invested per entry; 0 = use the quantity written in strategy.entry'
          )
          strat(
            'Max % of bar volume',
            e.named?.volume_limit_pct,
            0,
            '0',
            '100',
            '1',
            'Max share of a bar volume one entry may fill; 0 = unlimited'
          )
          strat(
            'Commission % per side',
            e.named?.commission_value ?? e.named?.commission_percent,
            0,
            '0',
            '',
            '0.01',
            'Fee charged on each entry and exit'
          )
          strat(
            'Slippage',
            e.named?.slippage,
            0,
            '0',
            '',
            '0.01',
            'Worse fill in price units on every entry and exit'
          )
          emit('STRAT', 'config')
          emit('PUSH', 0)
          break
        }
        {
          const sm = /^strategy\.(entry|close|close_all|exit)$/.exec(e.callee)
          if (sm && sm[1] === 'exit') {
            // strategy.exit(id, from_entry, stop=, limit=) — stop/limit are absolute prices
            const from = e.args[1] ?? e.named?.from_entry
            const stop = e.named?.stop
            const limit = e.named?.limit
            if (from) compileExpr(from)
            else emit('PUSH', '')
            if (stop) compileExpr(stop)
            else emit('PUSH', NaN)
            if (limit) compileExpr(limit)
            else emit('PUSH', NaN)
            emit('STRAT', 'exit')
            emit('PUSH', 0)
            break
          }
          if (sm) {
            const kind = sm[1]
            const id = e.args[0] ?? e.named?.id
            if (kind === 'close_all') emit('PUSH', '')
            else if (id) compileExpr(id)
            else throw new Error(`${e.callee}() needs an id`)
            const dir = kind === 'entry' ? (e.args[1] ?? e.named?.direction) : undefined
            const qty = kind === 'entry' ? (e.args[2] ?? e.named?.qty) : undefined
            if (dir) compileExpr(dir)
            else emit('PUSH', 1)
            if (qty) compileExpr(qty)
            else emit('PUSH', 1)
            const lim = kind === 'entry' ? (e.args[3] ?? e.named?.limit) : undefined
            const stp = kind === 'entry' ? (e.args[4] ?? e.named?.stop) : undefined
            if (lim || stp) {
              if (lim) compileExpr(lim)
              else emit('PUSH', NaN)
              if (stp) compileExpr(stp)
              else emit('PUSH', NaN)
              emit('STRAT', 'entryx')
            } else emit('STRAT', kind)
            emit('PUSH', 0)
            break
          }
        }
        if (e.callee === 'alert') {
          if (e.args.length < 1) throw new Error('alert(message, freq?) needs a message')
          emit('PUSH', 1)
          const m = e.args[0]
          if (m.kind === 'string') emit('ALERT', m.value)
          else {
            // runtime message (variable / concatenation): stack = [cond, message]
            compileExpr(m)
            emit('ALERT', '\u0000dyn')
          }
          emit('PUSH', 0)
          break
        }
        if (e.callee === 'alertcondition') {
          if (e.args.length < 1)
            throw new Error('alertcondition(condition, title?) needs a condition')
          compileExpr(e.args[0])
          // Pine: alertcondition(cond, title, message); the message is what the toast should show
          const t = e.args[2] ?? e.named?.message ?? e.args[1] ?? e.named?.title
          if (t && t.kind !== 'string') {
            compileExpr(t)
            emit('ALERT', '\u0000dyn')
          } else emit('ALERT', t && t.kind === 'string' ? t.value : 'Alert')
          emit('PUSH', 0)
          break
        }
        if (e.callee === 'barcolor') {
          // barcolor(color, offset=...) is not rendered: no-op
          emit('PUSH', 0)
          break
        }
        if (e.callee === 'bgcolor') {
          if (e.args.length < 1 || e.args.length > 2) {
            throw new Error('bgcolor(condition, color?) takes 1 or 2 arguments')
          }
          if (e.args.length === 1) {
            // Pine form bgcolor(color): the single arg is the runtime color (na = no band)
            compileExpr(e.args[0])
            emit('BGCOLOR', 'dyn')
            emit('PUSH', 0)
            break
          }
          compileExpr(e.args[0])
          const c = e.args[1]
          const col =
            c && c.kind === 'ident'
              ? (COLORS[c.name] ?? c.name)
              : c && c.kind === 'string'
                ? c.value
                : '#2962ff'
          emit('BGCOLOR', col)
          emit('PUSH', 0)
          break
        }
        if (e.callee === 'hline') {
          if (e.args.length !== 1) throw new Error('hline() takes exactly one price argument')
          compileExpr(e.args[0])
          emit('HLINE')
          emit('PUSH', 0)
          break
        }
        if (e.callee in TA_BUILTINS) {
          const want = TA_BUILTINS[e.callee]
          if (e.args.length !== want) {
            throw new Error(`${e.callee}() takes exactly ${want} argument(s)`)
          }
          e.args.forEach(compileExpr)
          emit('CALLTA', `${e.callee}@${taSites++}@${want}`)
          break
        }
        if (e.callee === 'timestamp' && (e.args.length === 1 || e.args.length === 5)) {
          e.args.forEach(compileExpr)
          emit('CALLN', e.args.length === 1 ? 'timestamp1' : 'timestamp5')
          break
        }
        if (e.callee === 'str.tostring' && e.args.length === 2) {
          e.args.forEach(compileExpr)
          emit('CALLN', 'str.tostring2')
          break
        }
        if (e.callee in MATH_BUILTINS) {
          const want = MATH_BUILTINS[e.callee]
          if (e.args.length !== want) {
            throw new Error(`${e.callee}() takes exactly ${want} argument(s)`)
          }
          e.args.forEach(compileExpr)
          emit('CALLN', e.callee)
          break
        }
        {
          const fn = fns.get(e.callee)
          if (fn) {
            const decl = fnMeta.get(e.callee)
            if (e.args.length > fn.argc) {
              throw new Error(`${e.callee}() takes at most ${fn.argc} argument(s)`)
            }
            const slots: Array<Expr | undefined> = []
            for (let k = 0; k < fn.argc; k++) slots.push(e.args[k])
            if (decl && e.named) {
              for (const [key, val] of Object.entries(e.named)) {
                const idx = decl.params.indexOf(key)
                if (idx < 0) throw new Error(`${e.callee}() has no parameter "${key}"`)
                slots[idx] = val
              }
            }
            slots.forEach((s, k) => {
              const x = s ?? decl?.defaults?.[k]
              if (!x) throw new Error(`${e.callee}() missing argument "${decl?.params[k]}"`)
              compileExpr(x)
            })
            emit('CALL', `${fn.addr}:${fn.argc}`)
            if (fn.addr < 0) pending.push({ idx: code.length - 1, name: e.callee })
            break
          }
        }
        throw new Error(`Unknown function "${e.callee}"`)
      case 'array':
        e.items.forEach(compileExpr)
        emit('MKARR', e.items.length)
        break
      case 'ternary': {
        compileExpr(e.cond)
        emit('JZ', -1)
        const jz = code.length - 1
        compileExpr(e.then)
        emit('JMP', -1)
        const jmp = code.length - 1
        code[jz].arg = code.length
        compileExpr(e.else)
        code[jmp].arg = code.length
        break
      }
      case 'ifexpr': {
        compileExpr(e.cond)
        emit('JZ', -1)
        const jz = code.length - 1
        compileBlockValue(e.then)
        emit('JMP', -1)
        const jmp = code.length - 1
        code[jz].arg = code.length
        if (e.else) compileBlockValue(e.else)
        else emit('PUSH', NaN)
        code[jmp].arg = code.length
        break
      }
      case 'forexpr': {
        const tmp = `$for${code.length}`
        emit('PUSH', NaN)
        emit('STORE', tmp)
        compileExpr(e.from)
        emit('STORE', e.name)
        const loopStart = code.length
        emit('LOAD', e.name)
        compileExpr(e.to)
        emit('GT')
        emit('JMPIF', -1)
        const jmpIdx = code.length - 1
        const ctx = { breaks: [] as number[], continues: [] as number[] }
        loops.push(ctx)
        compileBlockValue(e.body)
        emit('STORE', tmp)
        loops.pop()
        const incrementAt = code.length
        emit('LOAD', e.name)
        emit('PUSH', 1)
        emit('ADD')
        emit('STORE', e.name)
        emit('JMP', loopStart)
        const end = code.length
        code[jmpIdx].arg = end
        for (const b of ctx.breaks) code[b].arg = end
        for (const c of ctx.continues) code[c].arg = incrementAt
        emit('LOAD', tmp)
        break
      }
      case 'index':
        if (e.target.kind === 'ident' && SERIES_NAMES.includes(e.target.name)) {
          compileExpr(e.index)
          emit('SER', e.target.name)
          break
        }
        compileExpr(e.target)
        compileExpr(e.index)
        if (e.target.kind === 'ident' && !e.target.name.includes('.')) {
          emit('HIST', e.target.name)
        } else emit('IDX')
        break
      case 'unary':
        compileExpr(e.expr)
        emit('NOT')
        break
      case 'binary': {
        compileExpr(e.left)
        compileExpr(e.right)
        switch (e.op) {
          case '+':
            emit('ADD')
            break
          case '-':
            emit('SUB')
            break
          case '*':
            emit('MUL')
            break
          case '/':
            emit('DIV')
            break
          case '%':
            emit('MOD')
            break
          case '==':
            emit('EQ')
            break
          case '!=':
            emit('NE')
            break
          case '<':
            emit('LT')
            break
          case '<=':
            emit('LE')
            break
          case '>':
            emit('GT')
            break
          case '>=':
            emit('GE')
            break
          case 'and':
            emit('AND')
            break
          case 'or':
            emit('OR')
            break
          default:
            throw new Error(`Unknown operator ${e.op}`)
        }
        break
      }
    }
  }

  // Loop context: break jumps patch to loop end, continue jumps patch to the
  // loop's continue target (increment for `for`, condition for `while`).
  const loops: Array<{ breaks: number[]; continues: number[] }> = []

  const compileBlock = (body: Stmt[]): void => {
    for (const inner of body) compileStmt(inner)
  }

  // Value of a block used as an expression: last statement's value, else na.
  const compileBlockValue = (body: Stmt[]): void => {
    if (body.length === 0) {
      emit('PUSH', NaN)
      return
    }
    for (let k = 0; k < body.length - 1; k++) compileStmt(body[k])
    const last = body[body.length - 1]
    if (last.kind === 'expr') compileExpr(last.expr)
    else if (last.kind === 'assign') {
      compileStmt(last)
      emit('LOAD', last.name)
    } else {
      compileStmt(last)
      emit('PUSH', NaN)
    }
  }

  const compileStmt = (s: Stmt): void => {
    switch (s.kind) {
      case 'setindex':
        emit('LOAD', s.name)
        compileExpr(s.index)
        compileExpr(s.expr)
        emit('SETIDX')
        break
      case 'fn':
        throw new Error('Functions must be declared at top level')
      case 'return':
        if (!inFn) throw new Error('"return" outside of a function')
        if (s.expr) compileExpr(s.expr)
        else emit('PUSH', 0)
        emit('RET')
        break
      case 'if': {
        compileExpr(s.cond)
        emit('JZ', -1)
        const jzIdx = code.length - 1
        compileBlock(s.then)
        if (s.else) {
          emit('JMP', -1)
          const jmpIdx = code.length - 1
          code[jzIdx].arg = code.length
          compileBlock(s.else)
          code[jmpIdx].arg = code.length
        } else {
          code[jzIdx].arg = code.length
        }
        break
      }
      case 'while': {
        const loopStart = code.length
        compileExpr(s.cond)
        emit('JZ', -1)
        const jzIdx = code.length - 1
        const ctx = { breaks: [] as number[], continues: [] as number[] }
        loops.push(ctx)
        compileBlock(s.body)
        loops.pop()
        emit('JMP', loopStart)
        const end = code.length
        code[jzIdx].arg = end
        for (const b of ctx.breaks) code[b].arg = end
        for (const c of ctx.continues) code[c].arg = loopStart
        break
      }
      case 'break': {
        const ctx = loops[loops.length - 1]
        if (!ctx) throw new Error('"break" outside of a loop')
        emit('JMP', -1)
        ctx.breaks.push(code.length - 1)
        break
      }
      case 'continue': {
        const ctx = loops[loops.length - 1]
        if (!ctx) throw new Error('"continue" outside of a loop')
        emit('JMP', -1)
        ctx.continues.push(code.length - 1)
        break
      }
      case 'var':
        if (s.init) {
          compileExpr(s.init)
        } else {
          emit('PUSH', 0)
        }
        emit(inFn || loops.length > 0 ? 'STORE' : 'STOREV', s.name)
        break
      case 'tuple': {
        const e = s.expr
        const groups: Record<string, string[]> = {
          'ta.macd': ['ta.macd.line', 'ta.macd.signal', 'ta.macd.hist'],
          'ta.supertrend': ['ta.supertrend.line', 'ta.supertrend.dir'],
          'ta.bbands': ['ta.bbands.basis', 'ta.bbands.upper', 'ta.bbands.lower'],
          'ta.dmi': ['ta.dmi.plus', 'ta.dmi.minus', 'ta.dmi.adx'],
          'ta.kc': ['ta.kc.basis', 'ta.kc.upper', 'ta.kc.lower']
        }
        if (e.kind !== 'call' || !(e.callee in groups)) {
          compileExpr(e)
          const tmp = `$tup${code.length}`
          emit('STORE', tmp)
          s.names.forEach((n, i) => {
            emit('LOAD', tmp)
            emit('PUSH', i)
            emit('IDX')
            emit('STORE', n)
          })
          break
        }
        const parts = groups[e.callee]
        if (s.names.length > parts.length) {
          throw new Error(`${e.callee}() returns ${parts.length} values`)
        }
        const want = TA_BUILTINS[parts[0]]
        if (e.args.length !== want) {
          throw new Error(`${e.callee}() takes exactly ${want} argument(s)`)
        }
        s.names.forEach((n, i) => {
          e.args.forEach(compileExpr)
          emit('CALLTA', `${parts[i]}@${taSites++}@${want}`)
          emit('STORE', n)
        })
        break
      }
      case 'type':
        break
      case 'enum':
        s.members.forEach((m, i) => {
          enumConsts.add(s.name + '.' + m)
          emit('PUSH', i)
          emit('STORE', s.name + '.' + m)
        })
        break
      case 'assign':
        if (s.name.includes('.')) {
          const parts = s.name.split('.')
          emit('LOAD', parts[0])
          for (const f of parts.slice(1, -1)) emit('GETF', f)
          compileExpr(s.expr)
          emit('SETF', parts[parts.length - 1])
          break
        }
        compileExpr(s.expr)
        emit('STORE', s.name)
        break
      case 'expr':
        compileExpr(s.expr)
        // register form needs a static stack depth, so a statement's unused value is dropped
        if (!(s.expr.kind === 'call' && s.expr.callee === 'log')) emit('DROP')
        break
      case 'plot': {
        const site = plotSites++
        if (s.offsetExpr) compileExpr(s.offsetExpr)
        if (s.colorExpr) compileExpr(s.colorExpr)
        compileExpr(s.expr)
        if (s.display) {
          compileExpr(s.display)
          emit('CALLN', 'plot.gate')
        }
        let col = s.color ? hexOf(s.color) : PALETTE[site % PALETTE.length]
        if (s.color && s.color.startsWith('color.new|')) {
          const [, base, tr] = s.color.split('|')
          col = withAlpha(hexOf(base), Number(tr))
        }
        emit(
          'PLOT',
          `${site}|${s.title ?? 'plot ' + site}|${col}|${s.width ?? 1.5}|${s.colorExpr ? 'dyn' : ''}|${s.offset ?? 0}|${s.offsetExpr ? 'off' : ''}|${s.style ?? ''}|${s.level ?? 1}|${s.autoSize ? 'auto' : (s.size ?? '')}`
        )
        if (s.handle) {
          plotHandles.set(s.handle, site)
          emit('PUSH', site)
          emit('STORE', s.handle)
        }
        break
      }
      case 'for': {
        const stmt = s as ForStmt
        const toName = `$to${code.length}`
        const stepName = `$step${code.length}`
        compileExpr(stmt.from)
        emit('STORE', stmt.name)
        compileExpr(stmt.to)
        emit('STORE', toName)
        if (stmt.step) compileExpr(stmt.step)
        else {
          emit('PUSH', 1)
          emit('PUSH', 2)
          emit('LOAD', toName)
          emit('LOAD', stmt.name)
          emit('LT')
          emit('MUL')
          emit('SUB')
        }
        emit('STORE', stepName)

        const loopStart = code.length
        emit('LOAD', stmt.name)
        emit('LOAD', toName)
        emit('SUB')
        emit('LOAD', stepName)
        emit('MUL')
        emit('PUSH', 0)
        emit('GT')
        emit('JMPIF', -1)
        const jmpIdx = code.length - 1

        const ctx = { breaks: [] as number[], continues: [] as number[] }
        loops.push(ctx)
        compileBlock(stmt.body)
        loops.pop()

        const incrementAt = code.length
        emit('LOAD', stmt.name)
        emit('LOAD', stepName)
        emit('ADD')
        emit('STORE', stmt.name)
        emit('JMP', loopStart)
        const end = code.length
        code[jmpIdx].arg = end
        for (const b of ctx.breaks) code[b].arg = end
        for (const c of ctx.continues) code[c].arg = incrementAt
        break
      }
    }
  }

  const types = new Map<string, Array<{ name: string; init?: Expr }>>()
  for (const s of program.body) if (s.kind === 'type') types.set(s.name, s.fields)
  for (const s of program.body) {
    if (s.kind === 'enum') for (const m of s.members) enumConsts.add(s.name + '.' + m)
  }
  const fnDecls = program.body.filter((s): s is FnStmt => s.kind === 'fn')
  for (const f of fnDecls) {
    fnMeta.set(f.name, f)
    if (fns.has(f.name)) throw new Error(`Function "${f.name}" is already defined`)
    fns.set(f.name, { argc: f.params.length, addr: -1 })
  }
  if (fnDecls.length > 0) {
    emit('JMP', -1)
    const skip = code.length - 1
    for (const f of fnDecls) {
      fns.get(f.name)!.addr = code.length
      const savedLoops = loops.splice(0)
      inFn = true
      for (let k = f.params.length - 1; k >= 0; k--) emit('STORE', f.params[k])
      compileBlock(f.body)
      emit('PUSH', 0)
      emit('RET')
      inFn = false
      loops.push(...savedLoops)
    }
    code[skip].arg = code.length
    code[skip].a2 = 1
  }
  for (const s of program.body) if (s.kind !== 'fn') compileStmt(s)
  for (const p of pending) {
    const fn = fns.get(p.name)!
    code[p.idx].arg = `${fn.addr}:${fn.argc}`
  }
  emit('HALT')
  return code
}
