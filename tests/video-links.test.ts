import {test} from 'node:test'
import assert from 'node:assert/strict'
import {classifyVideoLink,parseCobalt,parseX} from '../lib/video-links.ts'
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
test('Cobalt redirect, tunnel and multi-media response',()=>{
  assert.equal(parseCobalt({status:'redirect',url:'https://video.twimg.com/a.mp4',filename:'a.mp4'}).filename,'a.mp4')
  assert.equal(parseCobalt({status:'tunnel',url:'https://resolver.example/tunnel?id=1',filename:'video.mp4'}).url,'https://resolver.example/tunnel?id=1')
  assert.equal(parseCobalt({status:'picker',picker:[{type:'photo',url:'https://example.com/a.jpg'},{type:'video',url:'https://example.com/b.mp4'}]}).url,'https://example.com/b.mp4')
  assert.throws(()=>parseCobalt({status:'local-processing'}))
  assert.throws(()=>parseCobalt({status:'redirect',url:'javascript:alert(1)'}))
})
test('X selects highest bitrate valid CDN MP4',()=>{
  const variants=[{content_type:'application/x-mpegURL',url:'https://video.twimg.com/a.m3u8',bit_rate:9999},{content_type:'video/mp4',url:'https://bad.example/a.mp4',bit_rate:5000},{content_type:'video/mp4',url:'https://video.twimg.com/low.mp4',bit_rate:100},{content_type:'video/mp4',url:'https://video.twimg.com/high.mp4',bit_rate:200}]
  assert.equal(parseX({includes:{media:[{type:'video',variants}]}}).url,'https://video.twimg.com/high.mp4')
  assert.throws(()=>parseX({}))
})
