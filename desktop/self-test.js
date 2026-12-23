'use strict'
// Run the installed app through the normal picker, graph and file diff paths.
// Only the native folder dialog is substituted with a disposable repository.
const fs = require('node:fs')
const {execFileSync} = require('node:child_process')
const path = require('node:path')
const assert = require('node:assert/strict')
const {setTimeout:delay} = require('node:timers/promises')

module.exports = async function check(contents, sample, git) {
  fs.mkdirSync(sample)
  const env = {
    HOME:sample, PATH:path.dirname(git), GIT_CONFIG_NOSYSTEM:'1',
    GIT_CONFIG_GLOBAL:process.platform === 'win32' ? 'NUL' : '/dev/null',
    GIT_AUTHOR_NAME:'Example', GIT_AUTHOR_EMAIL:'sample@example.invalid',
    GIT_COMMITTER_NAME:'Example', GIT_COMMITTER_EMAIL:'sample@example.invalid'
  }
  for (const k of ['SystemRoot', 'WINDIR', 'TEMP', 'TMP', 'PATHEXT']) {
    if (process.env[k]) env[k] = process.env[k]
  }
  const run = (...args) => execFileSync(git, args, {
    env, cwd:sample, encoding:'utf8', timeout:10000, windowsHide:true
  }).trim().replaceAll('\r\n', '\n')
  const commit = subject => {
    const credit = 'Co-authored-by: Codex <codex@openai.com>'
    fs.writeFileSync(path.join(sample, 'example.txt'), subject + '\n')
    run('add', 'example.txt')
    run('-c', 'maintenance.auto=false', 'commit', '-q', '-m', subject, '-m', credit)
    assert.equal(run('log', '-1', '--format=%B'), subject + '\n\n' + credit)
  }
  const page = script => contents.executeJavaScript(script)
  async function until(script, message, ms = 10000) {
    const deadline = Date.now() + ms
    do {
      if (await page(script)) return
      await delay(50)
    } while (Date.now() < deadline)
    throw new Error(message)
  }
  console.log('Runtime:', process.versions.electron, run('--version'))
  run('init', '-q', '-b', 'main', '--template=')
  commit('Initial sample')
  await until('document.querySelector("#choices[open] #pick") !== null', 'Project picker missing')
  assert(await page('!document.hidden && !location.hash && !window.require && !window.process'))
  await page('document.getElementById("pick").click()')
  await until('document.querySelector("#rows .row.head .subject")?.textContent.includes("Initial sample")',
    'First commit was not rendered')
  await until('!!document.querySelector("#rows .row.head circle")', 'Commit marker missing')
  const start = Date.now()
  commit('Updated sample')
  await until('document.querySelector("#rows .row.head .subject")?.textContent.includes("Updated sample")',
    'No live update after the second commit')
  console.log('Rendered update in', Date.now() - start, 'ms including the commit')
  await page('document.querySelector("#rows .row.head").click()')
  await until('document.querySelector("#details h2")?.textContent === "Updated sample" && !!document.querySelector("#details .file")',
    'File list missing')
  await page('document.querySelector("#details .file").click()')
  await until('document.querySelector("#patch .plus .source")?.textContent.includes("Updated sample")',
    'File diff missing')
  await page('document.getElementById("diff").close(); document.getElementById("live").click()')
  console.log('PASS: isolated renderer, project picker, graph, live update and file diff')
}
