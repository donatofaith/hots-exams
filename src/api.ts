import { authClient } from "./auth-client";
export async function adminRequest<T>(path:string,init:RequestInit={}):Promise<T>{
 const {data,error}=await authClient.token();
 const token=typeof data==="string"?data:(data as {token?:string}|null)?.token;
 if(error||!token)throw new Error("Your session has expired. Sign in again.");
 const response=await fetch(path,{...init,headers:{...(init.body?{"Content-Type":"application/json"}:{}),...(init.headers??{}),Authorization:"Bearer "+token}});
 const payload=await response.json().catch(()=>({}));
 if(!response.ok)throw new Error(typeof payload.error==="string"?payload.error:"The request could not be completed.");
 return payload as T;
}