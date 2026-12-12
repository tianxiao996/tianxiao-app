/* Profile layout adapted from Tabler's profile page (MIT). Cropping: Cropper.js 1.6.2 (MIT). */
let avatarCropper = null, avatarObjectUrl = null, avatarSaving = false, avatarPickerAccount = null, avatarCropAccount = null;
function avatarNotice(message){
  if(document.getElementById("adminIdentityDialog")?.open)document.getElementById("adminIdentityStatus").textContent=message;
  else showToast(message);
}
function isCurrentAvatarAccount(account){
  if(!account?.sessionToken||account.sessionToken!==currentUser?.sessionToken||account.userId!==currentUser.userId||!!account.isAdmin!==!!currentUser.isAdmin)return false;
  const adminToken=sessionStorage.getItem("ADMIN_TOKEN");
  if(account.isAdmin)return account.sessionToken===adminToken;
  if(adminToken)return false;
  try{
    const saved=JSON.parse(localStorage.getItem("tx_user"));
    return account.sessionToken===(saved?.sessionToken||saved?.token);
  }catch{return false}
}
function chooseUserAvatar(pastedFile){
  if(!currentUser){openUserModal();return}
  if(!isCurrentAvatarAccount(currentUser)){avatarNotice("账号已切换，请重新打开主页");return}
  if(_isUserBanned){avatarNotice("账号被封禁，无法修改头像");return}
  if(pastedFile instanceof File){prepareAvatar(pastedFile,currentUser);return}
  const input=document.getElementById(currentUser.isAdmin?"adminAvatarFile":"userAvatarFile");
  avatarPickerAccount=currentUser;
  input.oncancel=()=>{avatarPickerAccount=null};
  input.click();
}
function onUserAvatarFile(input){
  const file=input.files[0],account=avatarPickerAccount;input.value="";avatarPickerAccount=null;if(!file||avatarSaving)return;
  prepareAvatar(file,account);
}
document.addEventListener('paste',event=>{
  if(!currentUser||avatarSaving||document.getElementById('avatarCropModal')?.open)return;
  const adminDialog=document.getElementById('adminIdentityDialog');
  const profile=document.querySelector('#userHomeModal.show #profileRoot:not([hidden])');
  const scope=currentUser.isAdmin?adminDialog:profile;
  if(!scope||scope.closest('[inert]'))return;
  if(currentUser.isAdmin&&(!adminDialog.open||document.getElementById('adminAvatarButton')?.disabled))return;
  if(document.querySelector('dialog[open]:not(#adminIdentityDialog)'))return;
  if(!scope.contains(event.target)&&event.target!==document.body)return;
  if(event.target.closest?.('input,textarea,[contenteditable]')||document.querySelector('#memeImageManager:not([hidden])'))return;
  const files=ResourceImageTools.pastedImages(event);
  if(!files.length)return;
  event.preventDefault();
  if(files.length!==1)return avatarNotice('头像每次只能粘贴一张图片');
  chooseUserAvatar(files[0]);
});
function prepareAvatar(file,account){
  if(!isCurrentAvatarAccount(account)){avatarNotice("账号已切换，请重新选择图片");return}
  if(!["image/jpeg","image/png","image/webp"].includes(file.type)){avatarNotice("请选择 JPG、PNG 或 WebP 图片");return}
  if(file.size>10*1024*1024){avatarNotice("原图请控制在 10 MB 内");return}
  closeAvatarCrop();avatarCropAccount=account;avatarObjectUrl=URL.createObjectURL(file);
  const image=document.getElementById("avatarCropImage"),modal=document.getElementById("avatarCropModal");
  document.getElementById("avatarCropStatus").textContent="";
  modal.showModal();
  image.onload=()=>{
    if(!image.naturalWidth||image.naturalWidth>16384||image.naturalHeight>16384||image.naturalWidth*image.naturalHeight>40000000){closeAvatarCrop();avatarNotice("图片尺寸过大，请选择较小的图片");return}
    avatarCropper=new Cropper(image,{aspectRatio:1,viewMode:1,dragMode:"move",autoCropArea:1,preview:".avatar-crop-preview",background:false,responsive:true,restore:false,checkOrientation:true,zoomOnWheel:true,cropBoxMovable:true,cropBoxResizable:true,toggleDragModeOnDblclick:false});
    document.getElementById("avatarSaveBtn").focus();
  };
  image.onerror=()=>{closeAvatarCrop();avatarNotice("图片无法读取，请重新选择")};image.src=avatarObjectUrl;
}
function closeAvatarCrop(){
  if(avatarSaving)return;
  if(avatarCropper){avatarCropper.destroy();avatarCropper=null}
  const image=document.getElementById("avatarCropImage");
  image.onload=null;image.onerror=null;image.removeAttribute("src");
  if(avatarObjectUrl){URL.revokeObjectURL(avatarObjectUrl);avatarObjectUrl=null}
  avatarCropAccount=null;
  const modal=document.getElementById("avatarCropModal");if(modal.open)modal.close();
}
function zoomAvatarCrop(amount){if(!avatarSaving)avatarCropper?.zoom(amount)}
function rotateAvatarCrop(){if(!avatarSaving)avatarCropper?.rotate(90)}
function resetAvatarCrop(){if(!avatarSaving)avatarCropper?.reset()}
function updateOpenCommentAvatar(account){
  const section=document.getElementById("commentSection");
  if(!section||!currentCommentCardId)return;
  if(!section.dataset.commentsReady){loadComments(currentCommentCardId);return}
  const portrait=section.querySelector("#commentInputArea img");
  if(portrait)portrait.src=account.avatar;
  const ownComments=(_cachedComments||[]).filter(comment=>comment.userId===account.userId);
  if(ownComments.length){
    for(const comment of ownComments)comment.avatar=account.avatar;
    renderCommentList(_cachedComments,currentCommentCardId);
  }
}
async function saveUserAvatar(){
  if(!avatarCropper||avatarSaving)return;
  const account=avatarCropAccount;
  const status=document.getElementById("avatarCropStatus"),button=document.getElementById("avatarSaveBtn");
  avatarSaving=true;button.disabled=true;status.textContent="正在上传头像...";
  try{
    const canvas=avatarCropper.getCroppedCanvas({width:512,height:512,fillColor:"#fff",imageSmoothingEnabled:true,imageSmoothingQuality:"high"});
    if(!canvas)throw new Error("图片还没准备好，请稍后重试");
    const blob=await new Promise(resolve=>canvas.toBlob(resolve,"image/jpeg",.9));if(!blob)throw new Error("裁剪失败，请重新选择图片");
    if(!isCurrentAvatarAccount(account))throw new Error("账号已切换，请取消后重新选择图片");
    const response=await fetch(USER_API+"/api/user/avatar/upload",{method:"POST",headers:{Authorization:"Bearer "+account.sessionToken,"Content-Type":"image/jpeg"},body:blob});
    const data=await response.json();if(!response.ok||!data.success)throw new Error(data.error||"上传失败，请重试");
    avatarSaving=false;closeAvatarCrop();
    if(!isCurrentAvatarAccount(account))return;
    currentUser.avatar=data.avatar;
    if(account.isAdmin)window.dispatchEvent(new Event("account-avatar-updated"));
    else{
      localStorage.setItem("tx_user",JSON.stringify(currentUser));
      if(_userHomeData)_userHomeData.avatar=data.avatar;
      renderUserHome(_userHomeData||currentUser);showToast("头像已更新");
    }
    updateOpenCommentAvatar(currentUser);
  }catch(error){status.textContent=error.message||"上传失败，请重试"}finally{avatarSaving=false;button.disabled=false}
}
document.getElementById("avatarCropModal").addEventListener("cancel",event=>{event.preventDefault();closeAvatarCrop()});
