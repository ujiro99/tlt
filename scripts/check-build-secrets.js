const fs = require('fs')
const path = require('path')
const patterns = [/GOCSPX-[\w-]+/, /client_secret\s*=/i, /CLIENT_SECLET/, /TLT_PRIVATE_BUILD_CANARY/]
const secret = process.env.CLIENT_SECLET || process.env.CLIENT_SECRET
function scan(dir) {
  for (const item of fs.readdirSync(dir, { withFileTypes: true })) {
    const file = path.join(dir, item.name)
    if (item.isDirectory()) scan(file)
    else {
      const content = fs.readFileSync(file, 'utf8')
      if (patterns.some((pattern) => pattern.test(content)) || (secret && content.includes(secret))) {
        throw new Error('Unexpected credential material in ' + file)
      }
    }
  }
}
scan('dist')
console.log('Build credential check passed')
