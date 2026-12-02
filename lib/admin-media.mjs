import {db,rest,rpc,Failure} from './db.mjs'
import {randomUUID} from 'node:crypto'

export async function mediaPath(value,publish){
 if(!value)return null
 const match=/^\/media\/(published|drafts)\/([a-f0-9-]+)\.(jpg|png|webp)$/.exec(value)
 if(!match)throw new Failure(400,'Выберите изображение в карточке.')
 const [,bucket,stem,ext]=match
 const source=stem.slice(0,36)+'.'+ext
 if(!publish)return '/media/drafts/'+source
 if(bucket==='published')return value
 const destination=stem+'-'+randomUUID()+'.'+ext
 const path='/media/published/'+destination
 await rest('retired_media',{method:'POST',data:{path,eligible_at:new Date(Date.now()+3600000).toISOString()}})
 await db('/storage/v1/object/copy',{method:'POST',data:{bucketId:'drafts',sourceKey:source,destinationBucket:'published',destinationKey:destination}})
 return path
}
export async function cleanupMedia(){
 const rows=await rpc('unused_public_media')
 if(!rows.length)return
 await db('/storage/v1/object/published',{method:'DELETE',data:{prefixes:rows.map(row=>row.path.split('/').at(-1))}})
 for(const {path} of rows)await rest('retired_media?path=eq.'+encodeURIComponent(path),{method:'DELETE'})
}
