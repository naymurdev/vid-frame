import {test} from 'node:test'
import assert from 'node:assert/strict'
import {classifyVideoLink,parseX} from '../lib/video-links.ts'
test('X posts and legacy Twitter URLs normalize',()=>{
  assert.deepEqual(classifyVideoLink('https://twitter.com/example/status/123?s=20'),{platform:'x',url:'https://x.com/i/web/status/123',id:'123'})
})
test('YouTube watch and Shorts links normalize',()=>{
  for(const url of ['https://youtu.be/dQw4w9WgXcQ','https://www.youtube.com/shorts/dQw4w9WgXcQ','https://www.youtube.com/watch?v=dQw4w9WgXcQ&list=abc']){
    assert.equal(classifyVideoLink(url).url,'https://www.youtube.com/watch?v=dQw4w9WgXcQ')
  }
})
test('Facebook video, Reel and share links',()=>{
  assert.equal(classifyVideoLink('https://www.facebook.com/example/videos/123/').url,'https://www.facebook.com/watch/?v=123')
  assert.equal(classifyVideoLink('https://www.facebook.com/reel/123').platform,'facebook')
  assert.equal(classifyVideoLink('https://fb.watch/abc/').platform,'facebook')
})
test('Reject malformed links and credentials',()=>{
  for(const url of ['http://x.com/a/status/1','https://user:pass@x.com/a/status/1','https://x.com/home','https://youtube.com/@example','https://facebook.com/profile.php?id=1','https://x.com:123/a/status/1'])assert.throws(()=>classifyVideoLink(url))
})
test('Lookalike domain is never treated as a social provider',()=>{
  assert.equal(classifyVideoLink('https://x.com.evil.example/user/status/1').platform,'direct')
})
test('worker platform links normalize without tracking parameters',()=>{
  for(const [url, platform] of [
    ['https://www.tiktok.com/@creator/video/123?x=1', 'tiktok'],
    ['https://www.reddit.com/r/videos/comments/abc/title/?x=1', 'reddit'],
    ['https://www.bilibili.com/video/BV1234?x=1', 'bilibili'],
  ]){
    assert.equal(classifyVideoLink(url).platform,platform)
    assert.equal(classifyVideoLink(url).url,url.split('?')[0])
  }
  assert.equal(classifyVideoLink('https://vm.tiktok.com.evil.example/abc').platform,'direct')
})
test('X selects highest bitrate valid CDN MP4',()=>{
  const variants=[{content_type:'application/x-mpegURL',url:'https://video.twimg.com/a.m3u8',bit_rate:9999},{content_type:'video/mp4',url:'https://bad.example/a.mp4',bit_rate:5000},{content_type:'video/mp4',url:'https://video.twimg.com/low.mp4',bit_rate:100},{content_type:'video/mp4',url:'https://video.twimg.com/high.mp4',bit_rate:200}]
  assert.equal(parseX({includes:{media:[{type:'video',variants}]}}).url,'https://video.twimg.com/high.mp4')
  assert.throws(()=>parseX({}))
})

import { allowedPage, parseFacebookPage, parseYouTubePage, parseXPage } from '../lib/resolvers/public-media.ts'
test('public Facebook direct media',()=>{
  assert.equal(parseFacebookPage('{"browser_native_hd_url":"https://video.fbcdn.net/a.mp4"}')?.url,'https://video.fbcdn.net/a.mp4')
  assert.equal(parseFacebookPage('{"browser_native_hd_url":"https://fbcdn.net.evil.example/a.mp4"}'),undefined)
})
test('public X meta media',()=>{
  assert.equal(parseXPage('<meta content="https://video.twimg.com/a.mp4?x=1&amp;y=2" property="og:video">')?.url,'https://video.twimg.com/a.mp4?x=1&y=2')
  assert.equal(parseXPage('<meta content="https://evil.example/a.mp4" property="og:video">'),undefined)
})
test('public YouTube only directly exposed playable MP4',()=>{
  const player={playabilityStatus:{status:'OK'},videoDetails:{videoId:'dQw4w9WgXcQ'},streamingData:{formats:[{mimeType:'video/mp4',url:'https://r1.googlevideo.com/videoplayback?itag=18',height:360}]}}
  const html='var ytInitialPlayerResponse = '+JSON.stringify(player)+';'
  assert.equal(parseYouTubePage(html,'dQw4w9WgXcQ')?.url,'https://r1.googlevideo.com/videoplayback?itag=18')
  assert.equal(parseYouTubePage(html,'differentId'),undefined)
  assert.equal(parseYouTubePage('var ytInitialPlayerResponse = '+JSON.stringify({...player,playabilityStatus:{status:'LOGIN_REQUIRED'}}),'dQw4w9WgXcQ'),undefined)
  assert.equal(parseYouTubePage('var ytInitialPlayerResponse = '+JSON.stringify({...player,streamingData:{formats:[{mimeType:'video/mp4',signatureCipher:'s=abc'}]}}),'dQw4w9WgXcQ'),undefined)
})
test('redirect destinations stay on known HTTPS platform hosts',()=>{
  assert.equal(allowedPage('facebook',new URL('https://www.facebook.com/reel/1')),true)
  for(const raw of ['http://facebook.com','https://facebook.com.evil.example','https://127.0.0.1','https://facebook.com:1234','https://user@facebook.com'])assert.equal(allowedPage('facebook',new URL(raw)),false)
})
