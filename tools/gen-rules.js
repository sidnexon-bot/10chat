// Generuje pravidla RTDB pro uzel /chat (database.rules.chat.json). Pravidla jsou dlouhá, proto se skládají z pojmenovaných částí.
// Použití: node tools/gen-rules.js            → zapíše database.rules.chat.json
//          node tools/gen-rules.js merge cesta/k/database.rules.json   → vloží/aktualizuje uzel "chat" v hlavním souboru pravidel
const fs = require("fs")

const M = "auth != null && root.child('membersByUid').child(auth.uid).exists()"
const ROLE = "root.child('rolesByUid').child(auth.uid).val()"
const MOD = `(${ROLE} === 'ADMIN' || ${ROLE} === 'Owner')`
const UNKNOWN_ROLE = `(${ROLE} !== 'GUEST' && ${ROLE} !== 'ART' && ${ROLE} !== 'ADMIN' && ${ROLE} !== 'Owner')`
// přístup do kanálu cidExpr: správce vždy; jinak role musí být v roles kanálu; neznámá role se bere jako MEMBER
const access = cidExpr => {
  const ch = `root.child('chat/rooms').child(${cidExpr})`
  return `(${MOD} || ${ch}.child('roles').child(${ROLE}).val() === true || (${UNKNOWN_ROLE} && ${ch}.child('roles/MEMBER').val() === true))`
}
const cidOf = rid => `root.child('chat/rooms').child(${rid}).child('cid').val()`
const canRead = rid => `${M} && ${access(cidOf(rid))}`
const canWrite = rid => `${canRead(rid)} && ${ROLE} !== 'GUEST'`
const str = (max, min = 1) => `newData.isString() && newData.val().length >= ${min} && newData.val().length <= ${max}`
const num = "newData.isNumber()"
// přílohy a samolepky smí ukazovat jen na naše úložiště, GIFy jen na CDN Giphy (žádné cizí obrázky, které by prozradily IP členů)
const FILE_URL = "newData.isString() && newData.val().length <= 600 && newData.val().matches(/^https:\\/\\/firebasestorage\\.googleapis\\.com\\/v0\\/b\\/base-39f52\\.firebasestorage\\.app\\/o\\/chat-/)"
const GIF_URL = "newData.isString() && newData.val().length <= 600 && newData.val().matches(/^https:\\/\\/media[0-9]*\\.giphy\\.com\\//)"
const dim = { ".validate": "newData.isNumber() && newData.val() > 0 && newData.val() <= 10000" }

const chat = {
  ".read": false,
  users: {
    ".read": M,
    $uid: {
      ".write": `${M} && auth.uid === $uid`,
      ".validate": "newData.hasChildren(['email']) && newData.child('email').val() === auth.token.email.toLowerCase()",
      email: { ".validate": "newData.isString()" },
      seen: { ".validate": num },
      joinedAt: { ".validate": `${num} && (!data.exists() || newData.val() === data.val())` },
      $other: { ".validate": false }
    }
  },
  presence: {
    ".read": M,
    $uid: {
      ".write": `${M} && auth.uid === $uid`,
      ".validate": "newData.hasChildren(['on', 'ts'])",
      on: { ".validate": "newData.isBoolean()" },
      ts: { ".validate": num },
      $other: { ".validate": false }
    }
  },
  rooms: {
    ".read": M,
    $rid: {
      ".validate": "$rid.matches(/^[A-Za-z0-9_-]{1,64}$/) && newData.hasChildren(['type', 'cid', 'name']) && (newData.child('type').val() === 'channel' || newData.child('type').val() === 'thread') && newData.child('type').val() === (data.exists() ? data.child('type').val() : newData.child('type').val()) && newData.child('cid').val() === (data.exists() ? data.child('cid').val() : newData.child('cid').val())",
      ".write": `${M} && ((!data.exists() && newData.child('type').val() === 'channel' && newData.child('cid').val() === $rid && ${MOD}) || (!data.exists() && newData.child('type').val() === 'thread' && newData.child('createdBy').val() === auth.uid && root.child('chat/rooms').child(newData.child('cid').val()).child('type').val() === 'channel' && ${M} && ${ROLE} !== 'GUEST' && ${access("newData.child('cid').val()")}) || (data.exists() && (${MOD} || data.child('createdBy').val() === auth.uid)))`,
      type: {}, cid: {},
      name: { ".validate": str(60) },
      topic: { ".validate": str(120, 0) },
      roles: { $r: { ".validate": "newData.isBoolean()" } },
      order: { ".validate": num },
      createdBy: { ".validate": "newData.isString()" },
      createdAt: { ".validate": num },
      archived: { ".validate": "newData.isBoolean()" },
      starter: { rid: { ".validate": "newData.isString()" }, mid: { ".validate": "newData.isString()" }, u: { ".validate": "newData.isString()" }, s: { ".validate": str(200, 0) }, $o: { ".validate": false } },
      // tyto čtyři údaje mění při odeslání zprávy každý, kdo smí do místnosti psát
      lastAt: { ".write": canWrite("$rid"), ".validate": num },
      lastBy: { ".write": canWrite("$rid"), ".validate": "newData.val() === auth.uid" },
      lastS: { ".write": canWrite("$rid"), ".validate": str(120, 0) },
      count: { ".write": canWrite("$rid"), ".validate": `${num} && newData.val() >= 0` },
      $other: { ".validate": false }
    }
  },
  messages: {
    $rid: {
      ".read": canRead("$rid"),
      $mid: {
        ".write": `${canWrite("$rid")} && ((!data.exists() && newData.child('uid').val() === auth.uid) || (data.exists() && newData.exists() && data.child('uid').val() === auth.uid) || (data.exists() && !newData.exists() && (data.child('uid').val() === auth.uid || ${MOD})))`,
        ".validate": "newData.hasChildren(['uid', 'text', 'ts']) && newData.child('uid').val() === (data.exists() ? data.child('uid').val() : auth.uid) && newData.child('ts').val() === (data.exists() ? data.child('ts').val() : now) && (newData.child('text').val().length > 0 || newData.child('ref').exists() || newData.child('att').exists() || newData.child('gif').exists() || newData.child('st').exists())",
        uid: { ".validate": "newData.isString()" },
        text: { ".validate": str(4000, 0) },
        ts: { ".validate": num },
        edited: { ".validate": num },
        replyTo: { ".validate": str(64) },
        ru: { ".validate": str(64) },
        rs: { ".validate": str(100, 0) },
        mentions: { $m: { ".validate": "newData.isBoolean()" } },
        ref: {
          ".validate": "newData.hasChildren(['t', 'rid'])",
          t: { ".validate": "newData.val() === 'msg' || newData.val() === 'room'" },
          rid: { ".validate": str(64) }, mid: { ".validate": str(64) }, u: { ".validate": str(64) },
          s: { ".validate": str(200, 0) }, n: { ".validate": str(80, 0) },
          $o: { ".validate": false }
        },
        att: {
          $i: {
            ".validate": "$i.matches(/^[0-5]$/) && newData.hasChildren(['u', 'n', 's'])",
            u: { ".validate": FILE_URL }, n: { ".validate": str(120) }, m: { ".validate": str(80, 0) },
            s: { ".validate": "newData.isNumber() && newData.val() >= 0 && newData.val() <= 20000000" }, w: dim, h: dim,
            $o: { ".validate": false }
          }
        },
        gif: {
          ".validate": "newData.hasChildren(['u', 'w', 'h'])",
          u: { ".validate": GIF_URL }, p: { ".validate": GIF_URL }, w: dim, h: dim, t: { ".validate": str(100, 0) },
          $o: { ".validate": false }
        },
        st: {
          ".validate": "newData.child('e').exists() !== newData.child('u').exists()",
          e: { ".validate": str(16) }, u: { ".validate": FILE_URL }, w: dim, h: dim,
          $o: { ".validate": false }
        },
        $other: { ".validate": false }
      }
    }
  },
  // sdílená knihovna vlastních samolepek: čte každý člen, přidává člen (ne host), maže autor nebo správce
  stickers: {
    ".read": M,
    $sid: {
      ".write": `${M} && ${ROLE} !== 'GUEST' && ((!data.exists() && newData.child('uid').val() === auth.uid) || (data.exists() && !newData.exists() && (data.child('uid').val() === auth.uid || ${MOD})))`,
      ".validate": "$sid.matches(/^[A-Za-z0-9_-]{1,64}$/) && newData.hasChildren(['uid', 'u', 'w', 'h', 'ts']) && newData.child('uid').val() === auth.uid",
      uid: { ".validate": "newData.isString()" }, u: { ".validate": FILE_URL }, w: dim, h: dim, ts: { ".validate": num },
      n: { ".validate": str(40, 0) },
      $o: { ".validate": false }
    }
  },
  reactions: {
    $rid: {
      ".read": canRead("$rid"),
      $mid: { $emoji: { ".validate": "$emoji.length <= 16", $uid: { ".write": `${canWrite("$rid")} && $uid === auth.uid`, ".validate": "newData.val() === true" } } }
    }
  },
  pins: {
    $rid: {
      ".read": canRead("$rid"),
      $mid: { ".write": `${canWrite("$rid")} && (${MOD} || root.child('chat/rooms').child($rid).child('createdBy').val() === auth.uid)`, ".validate": num }
    }
  },
  typing: { $rid: { ".read": canRead("$rid"), $uid: { ".write": `${canWrite("$rid")} && $uid === auth.uid`, ".validate": num } } },
  followers: { $rid: { ".read": canRead("$rid"), $uid: { ".write": `${canWrite("$rid")} && $uid === auth.uid`, ".validate": "newData.val() === true" } } },
  follows: { $uid: { ".read": `${M} && auth.uid === $uid`, ".write": `${M} && auth.uid === $uid`, $rid: { ".validate": "newData.val() === true" } } },
  reads: { $uid: { ".read": `${M} && auth.uid === $uid`, ".write": `${M} && auth.uid === $uid`, $rid: { ".validate": num } } },
  prefs: {
    $uid: {
      ".read": `${M} && auth.uid === $uid`, ".write": `${M} && auth.uid === $uid`,
      muted: { $rid: { ".validate": "newData.val() === true" } },
      push: { ".validate": "newData.isBoolean()" },
      last: { ".validate": "newData.isString() && newData.val().length <= 64" },
      $other: { ".validate": false }
    }
  },
  inbox: {
    $uid: {
      ".read": `${M} && auth.uid === $uid`,
      $nid: {
        // adresát oznámení označuje jako přečtené a maže; odesílatel zprávy smí založit nové oznámení jen pod svým jménem
        ".write": `${M} && (auth.uid === $uid || (!data.exists() && newData.child('from').val() === auth.uid))`,
        ".validate": "newData.hasChildren(['kind', 'from', 'rid', 'ts']) && newData.child('from').val() === (data.exists() ? data.child('from').val() : auth.uid) && newData.child('ts').val() === (data.exists() ? data.child('ts').val() : now)",
        kind: { ".validate": "newData.val() === 'mention' || newData.val() === 'reply' || newData.val() === 'thread'" },
        from: { ".validate": "newData.isString()" },
        rid: { ".validate": str(64) }, mid: { ".validate": str(64) },
        ts: { ".validate": num },
        s: { ".validate": str(120, 0) }, rn: { ".validate": str(80, 0) },
        read: { ".validate": "newData.isBoolean()" },
        $other: { ".validate": false }
      }
    }
  },
  push: {
    $uid: {
      ".read": false,
      $sub: {
        ".write": `${M} && auth.uid === $uid`,
        ".validate": "newData.hasChildren(['endpoint', 'p256dh', 'auth']) && newData.child('endpoint').val().matches(/^https:\\/\\/.{10,600}$/)",
        endpoint: {}, p256dh: { ".validate": str(200) }, auth: { ".validate": str(100) },
        ua: { ".validate": str(200, 0) }, ts: { ".validate": num },
        $other: { ".validate": false }
      }
    }
  }
}

const [, , mode, target] = process.argv
if (mode === "merge") {
  const file = target
  const text = fs.readFileSync(file, "utf8")
  const json = JSON.parse(text)
  const block = JSON.stringify(chat, null, 2).split("\n").map((l, i) => i ? "    " + l : l).join("\n")
  let out
  if (json.rules.chat) {
    // nahradit stávající uzel: najít jeho začátek a odpovídající konec
    const start = text.indexOf('"chat": {')
    let depth = 0, end = -1
    for (let i = text.indexOf("{", start); i < text.length; i++) { if (text[i] === "{") depth++; else if (text[i] === "}") { depth--; if (!depth) { end = i + 1; break } } }
    out = text.slice(0, start) + '"chat": ' + block + text.slice(end)
  } else {
    const idx = text.lastIndexOf("\n  }\n}")
    out = text.slice(0, idx) + ',\n    "chat": ' + block + text.slice(idx)
  }
  JSON.parse(out)
  fs.writeFileSync(file, out)
  console.log("Uzel chat vložen do", file)
} else {
  fs.writeFileSync(__dirname + "/../database.rules.chat.json", JSON.stringify({ rules: { chat } }, null, 2) + "\n")
  console.log("Zapsáno database.rules.chat.json")
}
