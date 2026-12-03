// Generuje pravidla RTDB pro uzel /chat (database.rules.chat.json). Pravidla jsou dlouhá, proto se skládají z pojmenovaných částí.
// Použití: node tools/gen-rules.js            → zapíše database.rules.chat.json
//          node tools/gen-rules.js merge cesta/k/database.rules.json   → vloží/aktualizuje uzel "chat" v hlavním souboru pravidel
const fs = require("fs")

const M = "auth != null && root.child('membersByUid').child(auth.uid).exists()"
const ROLE = "root.child('rolesByUid').child(auth.uid).val()"
const MOD = `(${ROLE} === 'ADMIN' || ${ROLE} === 'Owner')`
const UNKNOWN_ROLE = `(${ROLE} !== 'GUEST' && ${ROLE} !== 'ART' && ${ROLE} !== 'ADMIN' && ${ROLE} !== 'Owner')`
// Přístup do místnosti. Přístup nese kanál, vlákno s vlastním nastavením (own === true) nese svůj. Úrovně:
//   roles/{role}: true (starší zápis: čtení i psaní, host jen čtení), 'w' (čtení a psaní), 'r' (jen čtení)
//   acc/{uid}: 'w' | 'r' | 'x' (výjimka pro osobu, 'x' = nevidí; role vlastní skupiny se do acc rozepisují při uložení)
// Správce a vlastník vidí a píšou vždy. Neznámá role se bere jako MEMBER.
const nodeOf = rid => `(root.child('chat/rooms').child(${rid}).child('own').val() === true ? ${rid} : root.child('chat/rooms').child(${rid}).child('cid').val())`
const levels = key => {
  const ch = `root.child('chat/rooms').child(${key})`
  const U = `${ch}.child('acc').child(auth.uid).val()`, RV = `${ch}.child('roles').child(${ROLE}).val()`, MV = `${ch}.child('roles/MEMBER').val()`
  const okR = v => `(${v} === true || ${v} === 'r' || ${v} === 'w')`
  const okW = v => `(${v} === 'w' || (${v} === true && ${ROLE} !== 'GUEST'))`
  return {
    read: `(${MOD} || (${U} !== 'x' && (${U} === 'r' || ${U} === 'w' || ${okR(RV)} || (${UNKNOWN_ROLE} && ${okR(MV)}))))`,
    write: `(${MOD} || (${U} !== 'x' && (${U} === 'w' || (${U} !== 'r' && (${okW(RV)} || (${UNKNOWN_ROLE} && ${okW(MV)}))))))`
  }
}
const cidOf = rid => `root.child('chat/rooms').child(${rid}).child('cid').val()`
const canRead = rid => `${M} && ${levels(nodeOf(rid)).read}`
const canWrite = rid => `${M} && ${levels(nodeOf(rid)).write}`
const str = (max, min = 1) => `newData.isString() && newData.val().length >= ${min} && newData.val().length <= ${max}`
const num = "newData.isNumber()"
// přílohy a samolepky smí ukazovat jen na naše úložiště, GIFy jen na CDN Giphy (žádné cizí obrázky, které by prozradily IP členů)
const FILE_URL = "newData.isString() && newData.val().length <= 600 && newData.val().matches(/^https:\\/\\/firebasestorage\\.googleapis\\.com\\/v0\\/b\\/base-39f52\\.firebasestorage\\.app\\/o\\/chat-/)"
const GIF_URL = "newData.isString() && newData.val().length <= 600 && newData.val().matches(/^https:\\/\\/media[0-9]*\\.giphy\\.com\\//)"
const dim = { ".validate": "newData.isNumber() && newData.val() > 0 && newData.val() <= 10000" }

const msgAuthor = "root.child('chat/messages').child($rid).child($mid).child('uid').val() === auth.uid"
const postAuthor = "root.child('chat/feed/posts').child($aid).child($pid).child('uid').val() === auth.uid"
const AID = "$aid.matches(/^[A-Za-z0-9_-]{1,64}$/)"
// příspěvek nebo komentář na zdi: zakládá člen (ne host) pod svým jménem, upravuje autor, maže autor nebo správce
const feedWrite = `${M} && ${ROLE} !== 'GUEST' && ((!data.exists() && newData.child('uid').val() === auth.uid) || (data.exists() && newData.exists() && data.child('uid').val() === auth.uid) || (data.exists() && !newData.exists() && (data.child('uid').val() === auth.uid || ${MOD})))`
const parentAuthor = "(data.child('parent').exists() && root.child('chat/feed/comments').child($aid).child($pid).child(data.child('parent').val()).child('uid').val() === auth.uid)"
// předek o dvě úrovně výš (odpověď na odpověď maže i autor původního komentáře)
const grandAuthor = "(data.child('parent').exists() && root.child('chat/feed/comments').child($aid).child($pid).child(data.child('parent').val()).child('parent').exists() && root.child('chat/feed/comments').child($aid).child($pid).child(root.child('chat/feed/comments').child($aid).child($pid).child(data.child('parent').val()).child('parent').val()).child('uid').val() === auth.uid)"
const feedWriteC = `${M} && ${ROLE} !== 'GUEST' && ((!data.exists() && newData.child('uid').val() === auth.uid) || (data.exists() && newData.exists() && data.child('uid').val() === auth.uid) || (data.exists() && !newData.exists() && (data.child('uid').val() === auth.uid || ${MOD} || ${parentAuthor} || ${grandAuthor})))`
const feedBody = idx => ({
  uid: { ".validate": "newData.isString()" },
  text: { ".validate": str(4000, 0) },
  ts: { ".validate": num },
  edited: { ".validate": num },
  mentions: { $m: { ".validate": "newData.isBoolean()" } },
  att: {
    $i: {
      ".validate": `$i.matches(/^${idx}$/) && newData.hasChildren(['u', 'n', 's'])`,
      u: { ".validate": FILE_URL }, n: { ".validate": str(120) }, m: { ".validate": str(80, 0) },
      s: { ".validate": "newData.isNumber() && newData.val() >= 0 && newData.val() <= 20000000" }, w: dim, h: dim,
      $o: { ".validate": false }
    }
  },
  gif: {
    ".validate": "newData.hasChildren(['u', 'w', 'h'])",
    u: { ".validate": GIF_URL }, p: { ".validate": GIF_URL }, w: dim, h: dim, t: { ".validate": str(100, 0) },
    $o: { ".validate": false }
  }
})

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
  // naplánované hovory (/chat/plan/{rid}/{id}): zakládá, mění a ruší je jen server (funkce chatCallSchedule), klient je jen čte
  plan: {
    $rid: {
      ".read": canRead("$rid"),
      $pid: { ".write": false }
    }
  },
  // konferenční hovory: kdo je právě v hovoru místnosti (p/{uid}); zapisuje se jen sám za sebe, členové s právem psát, host nikdy. Pryč se člen smí odepsat vždy, správce smí uklidit cizí zbytky.
  calls: {
    $rid: {
      ".read": canRead("$rid"),
      p: {
        $uid: {
          ".write": `${M} && ((auth.uid === $uid && (!newData.exists() || (${canWrite("$rid")} && ${ROLE} !== 'GUEST'))) || (${MOD} && !newData.exists()))`,
          ".validate": "newData.hasChildren(['ts'])",
          ts: { ".validate": "newData.val() === now" },
          n: { ".validate": str(60, 0) },
          $other: { ".validate": false }
        }
      },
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
  // vlastní role (skupiny členů) pro přístup do kanálů a vláken; spravuje je správce
  roles: {
    ".read": M,
    $id: {
      ".write": `${M} && ${MOD}`,
      ".validate": "$id.matches(/^[A-Za-z0-9_-]{1,64}$/) && newData.hasChildren(['name'])",
      name: { ".validate": str(40) },
      color: { ".validate": "newData.isString() && newData.val().matches(/^#[0-9a-fA-F]{6}$/)" },
      createdAt: { ".validate": num },
      $other: { ".validate": false }
    }
  },
  roleUsers: { ".read": M, $id: { ".write": `${M} && ${MOD}`, $uid: { ".validate": "newData.val() === true" } } },
  rooms: {
    ".read": M,
    $rid: {
      ".validate": "$rid.matches(/^[A-Za-z0-9_-]{1,64}$/) && newData.hasChildren(['type', 'cid', 'name']) && (newData.child('type').val() === 'channel' || newData.child('type').val() === 'thread') && newData.child('type').val() === (data.exists() ? data.child('type').val() : newData.child('type').val()) && newData.child('cid').val() === (data.exists() ? data.child('cid').val() : newData.child('cid').val())",
      ".write": `${M} && ((!data.exists() && newData.child('type').val() === 'channel' && newData.child('cid').val() === $rid && ${MOD}) || (!data.exists() && newData.child('type').val() === 'thread' && newData.child('createdBy').val() === auth.uid && root.child('chat/rooms').child(newData.child('cid').val()).child('type').val() === 'channel' && ${M} && ${ROLE} !== 'GUEST' && ${levels("newData.child('cid').val()").write}) || (data.exists() && (${MOD} || data.child('createdBy').val() === auth.uid)))`,
      type: {}, cid: {},
      name: { ".validate": str(60) },
      topic: { ".validate": str(120, 0) },
      roles: { $r: { ".validate": "newData.val() === true || newData.val() === 'r' || newData.val() === 'w'" } },
      own: { ".validate": "newData.isBoolean()" },
      acc: { $u: { ".validate": "newData.val() === 'r' || newData.val() === 'w' || newData.val() === 'x'" } },
      uacc: { $u: { ".validate": "newData.val() === 'r' || newData.val() === 'w' || newData.val() === 'x'" } },
      croles: { $c: { ".validate": "newData.val() === 'r' || newData.val() === 'w'" } },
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
      // celou konverzaci smaže správce (mazání kanálu nebo vlákna)
      ".write": `${M} && !newData.exists() && (${MOD} || root.child('chat/rooms').child($rid).child('createdBy').val() === auth.uid)`,
      $mid: {
        ".write": `${canWrite("$rid")} && ((!data.exists() && newData.child('uid').val() === auth.uid) || (data.exists() && newData.exists() && data.child('uid').val() === auth.uid) || (data.exists() && !newData.exists() && (data.child('uid').val() === auth.uid || ${MOD})))`,
        ".validate": "newData.hasChildren(['uid', 'text', 'ts']) && newData.child('uid').val() === (data.exists() ? data.child('uid').val() : auth.uid) && newData.child('ts').val() === (data.exists() ? data.child('ts').val() : now) && (newData.child('text').val().length > 0 || newData.child('ref').exists() || newData.child('att').exists() || newData.child('gif').exists() || newData.child('st').exists() || newData.child('sys').exists())",
        uid: { ".validate": "newData.isString()" },
        text: { ".validate": str(4000, 0) },
        ts: { ".validate": num },
        edited: { ".validate": num },
        sys: { ".validate": "newData.val() === 'start' || newData.val() === 'end' || newData.val() === 'join' || newData.val() === 'leave'" },   // záznam o hovoru uprostřed konverzace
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
  // Feed: zeď každé akce (/akce/{aid}); příspěvky, komentáře s odpověďmi (jedna úroveň), reakce. Čte každý člen, píše člen (ne host).
  feed: {
    posts: {
      $aid: {
        ".read": M, ".validate": AID,
        $pid: {
          ".write": feedWrite,
          ".validate": `newData.hasChildren(['uid', 'text', 'ts']) && newData.child('uid').val() === (data.exists() ? data.child('uid').val() : auth.uid) && newData.child('ts').val() === (data.exists() ? data.child('ts').val() : now) && (newData.child('text').val().length > 0 || newData.child('att').exists() || newData.child('gif').exists() || newData.child('poll').exists()) && root.child('akce').child($aid).exists() && $pid.matches(/^[A-Za-z0-9_-]{1,64}$/) && (!data.exists() || newData.child('poll').exists() === data.child('poll').exists())`,
          ...feedBody("[0-5]"),
          // anketa: název, 2 až 6 možností (o0 až o5), jeden nebo více hlasů (multi), uzávěrka (nejpozději za rok); autor ji smí upravit,
          // typ (multi) jen dokud nikdo nehlasoval
          poll: {
            ".validate": "newData.hasChildren(['options', 'deadline']) && ((newData.child('options').child('o0').exists() ? 1 : 0) + (newData.child('options').child('o1').exists() ? 1 : 0) + (newData.child('options').child('o2').exists() ? 1 : 0) + (newData.child('options').child('o3').exists() ? 1 : 0) + (newData.child('options').child('o4').exists() ? 1 : 0) + (newData.child('options').child('o5').exists() ? 1 : 0)) >= 2",
            title: { ".validate": str(100) },
            multi: { ".validate": "newData.isBoolean() && (newData.val() === (data.exists() ? data.val() : false) || !root.child('chat/feed/votes').child($aid).child($pid).exists())" },
            deadline: { ".validate": "newData.isNumber() && ((data.exists() && newData.val() === data.val()) || (newData.val() > now && newData.val() <= now + 31622400000))" },
            options: { $o: { ".validate": "$o.matches(/^o[0-5]$/) && newData.hasChildren(['t'])", t: { ".validate": str(80) }, $x: { ".validate": false } } },
            $other: { ".validate": false }
          },
          $other: { ".validate": false }
        }
      }
    },
    comments: {
      $aid: {
        ".read": M, ".validate": AID,
        $pid: {
          // všechny komentáře najednou smí smazat spolu s příspěvkem jeho autor nebo správce
          ".write": `${M} && ${ROLE} !== 'GUEST' && !newData.exists() && (${MOD} || ${postAuthor})`,
          $cid: {
            ".write": feedWriteC,
            ".validate": `newData.hasChildren(['uid', 'text', 'ts']) && newData.child('uid').val() === (data.exists() ? data.child('uid').val() : auth.uid) && newData.child('ts').val() === (data.exists() ? data.child('ts').val() : now) && (newData.child('text').val().length > 0 || newData.child('att').exists() || newData.child('gif').exists()) && root.child('chat/feed/posts').child($aid).child($pid).exists() && $cid.matches(/^[A-Za-z0-9_-]{1,64}$/) && (!newData.child('parent').exists() || (root.child('chat/feed/comments').child($aid).child($pid).child(newData.child('parent').val()).exists() && (!root.child('chat/feed/comments').child($aid).child($pid).child(newData.child('parent').val()).child('parent').exists() || !root.child('chat/feed/comments').child($aid).child($pid).child(root.child('chat/feed/comments').child($aid).child($pid).child(newData.child('parent').val()).child('parent').val()).child('parent').exists())))`,
            ...feedBody("0"),
            parent: { ".validate": str(64) }, ru: { ".validate": str(64) },
            $other: { ".validate": false }
          }
        }
      }
    },
    // přehled akce pro seznam: poslední příspěvek a počet příspěvků (upravuje každý, kdo smí psát)
    meta: {
      ".read": M,
      $aid: {
        ".write": `${M} && ${ROLE} !== 'GUEST'`, ".validate": AID,
        lastAt: { ".validate": num }, lastBy: { ".validate": "newData.val() === auth.uid" }, lastS: { ".validate": str(120, 0) },
        posts: { ".validate": `${num} && newData.val() >= 0` },
        $other: { ".validate": false }
      }
    },
    // reakce jsou pod příspěvkem: reactions/{akce}/{příspěvek}/{cíl = příspěvek nebo komentář}/{emoji}/{uid}
    reactions: {
      $aid: {
        ".read": M,
        $pid: {
          // všechny reakce najednou smaže spolu s příspěvkem jeho autor nebo správce
          ".write": `${M} && ${ROLE} !== 'GUEST' && !newData.exists() && (${MOD} || ${postAuthor})`,
          $tid: {
            ".write": `${M} && ${ROLE} !== 'GUEST' && !newData.exists() && (${MOD} || ${postAuthor} || root.child('chat/feed/comments').child($aid).child($pid).child($tid).child('uid').val() === auth.uid || root.child('chat/feed/comments').child($aid).child($pid).child(root.child('chat/feed/comments').child($aid).child($pid).child($tid).child('parent').val()).child('uid').val() === auth.uid || (root.child('chat/feed/comments').child($aid).child($pid).child(root.child('chat/feed/comments').child($aid).child($pid).child($tid).child('parent').val()).child('parent').exists() && root.child('chat/feed/comments').child($aid).child($pid).child(root.child('chat/feed/comments').child($aid).child($pid).child(root.child('chat/feed/comments').child($aid).child($pid).child($tid).child('parent').val()).child('parent').val()).child('uid').val() === auth.uid))`,
            $emoji: { ".validate": "$emoji.length <= 16", $uid: { ".write": `${M} && ${ROLE} !== 'GUEST' && $uid === auth.uid`, ".validate": "newData.val() === true" } }
          }
        }
      }
    },
    // hlasy v anketách: votes/{akce}/{příspěvek}/{uid} = id možnosti (jedna volba) nebo { id: true, … } (více voleb); hlasovat, změnit i zrušit hlas lze jen do uzávěrky
    votes: {
      $aid: {
        ".read": M, ".validate": AID,
        $pid: {
          ".write": `${M} && ${ROLE} !== 'GUEST' && !newData.exists() && (${MOD} || ${postAuthor})`,
          $uid: {
            ".write": `${M} && ${ROLE} !== 'GUEST' && $uid === auth.uid && root.child('chat/feed/posts').child($aid).child($pid).child('poll/deadline').val() > now`,
            ".validate": `(root.child('chat/feed/posts').child($aid).child($pid).child('poll/multi').val() === true ? newData.hasChildren() : (newData.isString() && root.child('chat/feed/posts').child($aid).child($pid).child('poll/options').child(newData.val()).exists()))`,
            $o: { ".validate": `newData.val() === true && root.child('chat/feed/posts').child($aid).child($pid).child('poll/options').child($o).exists()` }
          }
        }
      }
    },
    // zobrazení příspěvků: views/{akce}/{příspěvek}/{uid} = čas prvního zobrazení; zapisuje si ho každý člen (i host) jen za sebe a jen jednou
    views: {
      $aid: {
        ".read": M, ".validate": AID,
        $pid: {
          ".write": `${M} && ${ROLE} !== 'GUEST' && !newData.exists() && (${MOD} || ${postAuthor})`,
          $uid: {
            ".write": `${M} && $uid === auth.uid && !data.exists() && root.child('chat/feed/posts').child($aid).child($pid).exists()`,
            ".validate": "newData.isNumber() && newData.val() === now"
          }
        }
      }
    },
    reads: { $uid: { ".read": `${M} && auth.uid === $uid`, ".write": `${M} && auth.uid === $uid`, $aid: { ".validate": num } } }
  },
  reactions: {
    $rid: {
      ".read": canRead("$rid"),
      ".write": `${M} && !newData.exists() && (${MOD} || root.child('chat/rooms').child($rid).child('createdBy').val() === auth.uid)`,
      // celou skupinu reakcí smí smazat jen spolu se zprávou její autor nebo správce (smazání zprávy to dělá v jedné dávce)
      $mid: { ".write": `${canWrite("$rid")} && !newData.exists() && (${MOD} || ${msgAuthor})`, $emoji: { ".validate": "$emoji.length <= 16", $uid: { ".write": `${canWrite("$rid")} && $uid === auth.uid`, ".validate": "newData.val() === true" } } }
    }
  },
  pins: {
    $rid: {
      ".read": canRead("$rid"),
      ".write": `${M} && !newData.exists() && (${MOD} || root.child('chat/rooms').child($rid).child('createdBy').val() === auth.uid)`,
      $mid: { ".write": `${canWrite("$rid")} && (${MOD} || root.child('chat/rooms').child($rid).child('createdBy').val() === auth.uid || (!newData.exists() && ${msgAuthor}))`, ".validate": num }
    }
  },
  // potvrzení o doručení a zobrazení: receipts/{místnost}/{zpráva}/{uid} = { d: doručeno, r: zobrazeno } (jen příjemce za sebe a jen jednou);
  // delivered/{místnost}/{uid} = čas, od kterého má člen doručené všechny zprávy (zapíše se, i když místnost nemá otevřenou)
  receipts: {
    $rid: {
      ".read": canRead("$rid"),
      ".write": `${M} && !newData.exists() && (${MOD} || root.child('chat/rooms').child($rid).child('createdBy').val() === auth.uid)`,
      $mid: {
        ".write": `${M} && !newData.exists() && (${MOD} || ${msgAuthor})`,
        $uid: {
          ".write": `${canRead("$rid")} && $uid === auth.uid && root.child('chat/messages').child($rid).child($mid).exists() && root.child('chat/messages').child($rid).child($mid).child('uid').val() !== auth.uid`,
          ".validate": "newData.hasChildren(['d'])",
          d: { ".validate": "newData.isNumber() && (data.exists() ? newData.val() === data.val() : newData.val() === now)" },
          r: { ".validate": "newData.isNumber() && (data.exists() ? newData.val() === data.val() : newData.val() === now)" },
          $other: { ".validate": false }
        }
      }
    }
  },
  delivered: { $rid: { ".read": canRead("$rid"), ".write": `${M} && !newData.exists() && (${MOD} || root.child('chat/rooms').child($rid).child('createdBy').val() === auth.uid)`, $uid: { ".write": `${canRead("$rid")} && $uid === auth.uid`, ".validate": "newData.isNumber() && newData.val() === now" } } },
  typing: { $rid: { ".read": canRead("$rid"), $uid: { ".write": `${canWrite("$rid")} && $uid === auth.uid`, ".validate": num } } },
  followers: { $rid: { ".read": canRead("$rid"), ".write": `${M} && !newData.exists() && (${MOD} || root.child('chat/rooms').child($rid).child('createdBy').val() === auth.uid)`, $uid: { ".write": `${canWrite("$rid")} && $uid === auth.uid`, ".validate": "newData.val() === true" } } },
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
        kind: { ".validate": "newData.val() === 'mention' || newData.val() === 'reply' || newData.val() === 'thread' || newData.val() === 'comment' || newData.val() === 'call'" },
        from: { ".validate": "newData.isString()" },
        rid: { ".validate": str(64) }, mid: { ".validate": str(64) }, aid: { ".validate": str(64) }, pid: { ".validate": str(64) },
        ts: { ".validate": num },
        s: { ".validate": str(120, 0) }, rn: { ".validate": str(80, 0) },
        read: { ".validate": "newData.isBoolean()" },
        $other: { ".validate": false }
      }
    }
  },
  // oznámení z 10base (zprávy do Discordu, viz functions/chatNotices.js): čtou členové kromě hostů, zapisuje jen server
  notices: {
    ".read": `${M} && ${ROLE} !== 'GUEST'`,
    ".write": false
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
