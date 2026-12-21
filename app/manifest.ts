import type {MetadataRoute} from 'next';
export default function manifest():MetadataRoute.Manifest{
 return {name:'Lexlieu',short_name:'Lexlieu',start_url:'/',display:'standalone',background_color:'#ffffff',theme_color:'#153d42',icons:[{src:'/brand/lexlieu-octopus-icon.svg',sizes:'any',type:'image/svg+xml'}]};
}
