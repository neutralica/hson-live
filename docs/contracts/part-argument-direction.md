# Directional Part arguments

Receiving declarations on a governed Part definition root use `type:local`.

```hson
<section hson:part arr:blocks=%{incomingBlocks} doc:nav=%{incomingNav}
  <p "^{blocks.0.title}"/>
  <hson-part ^{nav}/>
/>
```

The incoming parameters are `incomingBlocks` and `incomingNav`. The local names are `blocks` and `nav`. Use `^{...}` to read a local and `%{...}` to read an incoming parameter. Simple standalone references can omit braces, as in `^blocks` and `%incomingBlocks`; interpolation in quoted text still requires braces.

A connector supplies named arguments with `:parameter:type=value`.

```hson
<hson-part lib:at=components/column
  :incomingBlocks:arr=^{slide.blocks}
  :incomingNav:doc=^{nav}
/>
```

The leading colon marks outgoing direction. The header selects a receiving parameter and introduces no local in the caller. A whole typed local supplies its established kind to an unqualified send such as `:incomingBlocks=^blocks`; the receiving interface and presence rules still apply. A member of broad `data` alone does not establish a narrower kind. Numeric dot segments select array elements. Use a braced reference with a double-quoted dot segment for an exact key such as `^{slide."0"}`.

Use `data` for any admitted Data, `obj` for an object, and `arr` for an array. Use `doc` for Document content. Use a braced HSON Data operand such as `:blocks:arr={«»}` or a bare reference such as `:blocks:arr=^{blocks}`. Quoted text supplies a string value, including when the text happens to contain serialized JSON. A Document or Part template can insert explicit HSON Data source as a whole braced operand with `:blocks:arr={${blocks.toHson()}}`. Programmatic `.write({ incomingBlocks, incomingNav })` accepts the existing argument record. A JavaScript string supplied as Data stays a string. Use `Hson.data.fromSource()` for explicit source ingestion.

Bare `for:` and `per:` still establish iterators. `for:data=^{blocks}` assigns the array-item alias `data`. A named argument has its own direction marker, as in `:for:arr=^{blocks}`. `lib:at` and the separate `lib` selector keep their connector coordinate roles; governed coordinates are unquoted. Ordinary attributes and receiving declarations retain their contextual meaning.

### Authored source and portable graphs

Keep inferred operands in authored Part or Document source, including source emitted by the tagged producers. Generic Node and structural JSON reconstruction can preserve the attribute string without retaining whether it was a bare operand or quoted text. Sending arguments that require that distinction are rejected when the receiving context has no authored operand evidence.

A dynamic coordinate can forward a whole typed lexical binding. Write an explicit outgoing qualifier when the send reads maintained Data directly and its kind would otherwise have to come from a dynamically chosen receiver.

## Scalar receiving contracts

```hson
<section hson:part str:heading=%{title} num:total=%{count}
  <h2 "^{heading}"/>
  <span "Count: ^{total}"/>
/>
```

```hson
<hson-part lib:at=components/card :title:str="Hello" :count:num=1.25e2/>
```

A string operand accepts a quoted literal, a bare reference resolving to a string, or quoted interpolation of primitive values. A bare reference retains its type. An authored string escape such as `"\u0025{title}"` protects literal placeholder text. Strings supplied through `.write()` are already literal values. JavaScript substitutions cannot assemble a HSON reference across substitution boundaries.

A numeric operand accepts a bare finite Hson number or a whole bare reference resolving to a number. Signed zero survives capture and forwarding. A Boolean operand accepts bare `true` or `false` or a whole bare reference resolving to a Boolean. Neither qualifier performs implicit coercion.

An implicit receiving placeholder keeps its existing scalar contract. `<hson-part lib:at=ui/card :caption:str="Hello"/>` satisfies `<p hson:part "%{caption}"/>`. The caller's qualifier is checked first. The receiver still accepts only the established primitive values. A local declaration remains useful to name or reuse the argument.

The editor emits leading-colon arguments and preserves receiving navigation. Replace historical `parameter:type=value` or unqualified `parameter=value` at invocation sites. Regenerate stored Part source in the producer before restoring a cut that contains retired syntax. Exact source correspondence stays in force.
