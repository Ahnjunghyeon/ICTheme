// Windows 10/11. Small console helper. UTF-16 arguments, UTF-8 output.
// zig cc -target x86_64-windows-gnu -municode -std=c11 -Os -o native/CastleHost.exe native/castle.c -lole32 -luser32 -lshell32 -luuid -lwindowscodecs
#define COBJMACROS
#define UNICODE
#define _UNICODE
#undef _WIN32_WINNT
#define _WIN32_WINNT 0x0A00
#include <windows.h>
#include <shlobj.h>
#include <shobjidl.h>
#include <wincodec.h>
#include <stdio.h>
#include <stdlib.h>
#include <stdint.h>
#include <wchar.h>

static void line(const WCHAR *w) {
    if (!w) w = L"";
    int n = WideCharToMultiByte(CP_UTF8,0,w,-1,NULL,0,NULL,NULL);
    char *buf = malloc(n);
    if (!buf || !WideCharToMultiByte(CP_UTF8,0,w,-1,buf,n,NULL,NULL)) exit(7);
    puts(buf);
    free(buf);
}

// Report only a presentation state. Window titles and application names stay private.
enum View { APP, DESKTOP, SELF, FULL, DESKTOP_COVERED };

static int is_desktop(HWND window) {
    if (!window) return 0;
    HWND root=GetAncestor(window,GA_ROOT);
    HWND shell=GetShellWindow();
    if (root==GetDesktopWindow() || (root && root==shell)) return 1;
    if (!root || !shell) return 0;
    DWORD candidate_pid=0, shell_pid=0;
    GetWindowThreadProcessId(root,&candidate_pid);
    GetWindowThreadProcessId(shell,&shell_pid);
    if (!shell_pid || candidate_pid!=shell_pid) return 0;
    WCHAR cls[128]={0};
    GetClassNameW(root,cls,128);
    return !_wcsicmp(cls,L"Progman") || !_wcsicmp(cls,L"WorkerW");
}

static BOOL CALLBACK find_desktop_host(HWND window, LPARAM data) {
    HWND *host=(HWND *)data;
    if (is_desktop(window) && FindWindowExW(window,NULL,L"SHELLDLL_DefView",NULL) && IsWindowVisible(window)) {
        *host=window;
        return FALSE;
    }
    return TRUE;
}

static int place_desktop_dock(DWORD owner, HWND dock, RECT bounds) {
    DWORD dock_pid=0;
    if (dock) GetWindowThreadProcessId(dock,&dock_pid);
    if (!owner || dock_pid!=owner || bounds.right<=bounds.left || bounds.bottom<=bounds.top) return 2;
    HWND host=NULL;
    EnumWindows(find_desktop_host,(LPARAM)&host);
    if (!host) {
        fputs("Explorer desktop view was not found.\n",stderr);
        return 3;
    }
    POINT position={bounds.left,bounds.top};
    SetLastError(0);
    if (!MapWindowPoints(HWND_DESKTOP,host,&position,1) && GetLastError()!=0) return 4;

    LONG_PTR style=GetWindowLongPtrW(dock,GWL_STYLE);
    HWND old_parent=(style&WS_CHILD)?GetParent(dock):NULL;
    if (old_parent!=host) {
        // SetParent does not convert a popup to a child. Keep the existing rendering styles.
        SetLastError(0);
        if (!SetWindowLongPtrW(dock,GWL_STYLE,(style&~WS_POPUP)|WS_CHILD|WS_CLIPSIBLINGS) && GetLastError()!=0) return 4;
        SetLastError(0);
        if (!SetParent(dock,host) && GetLastError()!=0) {
            DWORD error=GetLastError();
            SetWindowLongPtrW(dock,GWL_STYLE,style);
            fprintf(stderr,"SetParent failed (%lu).\n",(unsigned long)error);
            return 4;
        }
    }
    // HWND_TOP raises the dock among the icon host's children only.
    if (!SetWindowPos(dock,HWND_TOP,position.x,position.y,bounds.right-bounds.left,bounds.bottom-bounds.top,
                      SWP_NOACTIVATE|SWP_FRAMECHANGED)) {
        DWORD error=GetLastError();
        if (old_parent!=host) {
            SetParent(dock,old_parent);
            SetWindowLongPtrW(dock,GWL_STYLE,style);
        }
        fprintf(stderr,"SetWindowPos failed (%lu).\n",(unsigned long)error);
        return 4;
    }
    if (GetAncestor(dock,GA_PARENT)!=host) return 4;
    return 0;
}

static int desktop_surface_visible(HWND dock) {
    // A taskbar button can retain foreground focus after Show Desktop.
    RECT area;
    if (!SystemParametersInfoW(SPI_GETWORKAREA,0,&area,0)) return 0;
    for (int row=1; row<=2; row++) {
        for (int column=1; column<=2; column++) {
            POINT at={area.left+(area.right-area.left)*column/3,area.top+(area.bottom-area.top)*row/3};
            HWND window=WindowFromPoint(at);
            if (!is_desktop(window) && (!dock || (window!=dock && GetAncestor(window,GA_ROOT)!=dock))) return 0;
        }
    }
    return 1;
}

static enum View desktop_state(HWND dock) {
    if (!dock || !IsWindow(dock)) return DESKTOP;
    if (!IsWindowVisible(dock) || IsIconic(dock)) return DESKTOP_COVERED;
    RECT bounds;
    if (!GetWindowRect(dock,&bounds)) return DESKTOP;
    int behind=0;
    for (int column=1; column<=3; column++) {
        POINT at={bounds.left+(bounds.right-bounds.left)*column/4,bounds.top+(bounds.bottom-bounds.top)/2};
        HWND window=WindowFromPoint(at);
        if (window==dock || GetAncestor(window,GA_ROOT)==dock) continue;
        // Leave foreground apps and desktop menus alone.
        if (!is_desktop(window)) return DESKTOP;
        behind=1;
    }
    return behind?DESKTOP_COVERED:DESKTOP;
}

static enum View foreground(DWORD owner,HWND dock) {
    HWND win = GetForegroundWindow();
    if (is_desktop(win)) return desktop_state(dock);
    if (!win || IsIconic(win) || !IsWindowVisible(win)) {
        return desktop_surface_visible(dock)?desktop_state(dock):APP;
    }
    DWORD pid=0;
    GetWindowThreadProcessId(win,&pid);
    if(pid==owner) return SELF;
    wchar_t cls[128] = {0};
    GetClassNameW(win,cls,128);
    if (!_wcsicmp(cls,L"Shell_TrayWnd") || !_wcsicmp(cls,L"Shell_SecondaryTrayWnd")) {
        return desktop_surface_visible(dock)?desktop_state(dock):APP;
    }
    MONITORINFO mi = {0};
    mi.cbSize = sizeof mi;
    HMONITOR mon = MonitorFromWindow(win,MONITOR_DEFAULTTONULL);
    if (!mon || !GetMonitorInfoW(mon,&mi) || !(mi.dwFlags & MONITORINFOF_PRIMARY)) return 0;
    RECT r;
    if (!GetClientRect(win,&r)) return 0;
    POINT start={r.left,r.top}, end={r.right,r.bottom};
    if (!ClientToScreen(win,&start) || !ClientToScreen(win,&end)) return 0;
    RECT m = mi.rcMonitor;
    return start.x<=m.left+1 && start.y<=m.top+1 && end.x>=m.right-1 && end.y>=m.bottom-1 ? FULL : APP;
}
static int watch(DWORD pid, HWND dock) {
    HANDLE h=OpenProcess(SYNCHRONIZE,FALSE,pid);
    if (!h) return 5;
    DWORD window_pid=0;
    if (dock) GetWindowThreadProcessId(dock,&window_pid);
    if (window_pid!=pid) dock=NULL;
    int last=-1;
    do {
        const char *names[]={"app","desktop","self","full","desktop-covered"};
        int val=(int)foreground(pid,dock);
        if (val != last) { puts(names[val]); fflush(stdout); last=val; }
    } while (WaitForSingleObject(h,200)==WAIT_TIMEOUT);
    CloseHandle(h);
    return 0;
}

static int is_photo_file(const WCHAR *file) {
    if (!file || !*file) return 0;
    DWORD attributes=GetFileAttributesW(file);
    return attributes!=INVALID_FILE_ATTRIBUTES && !(attributes&FILE_ATTRIBUTE_DIRECTORY);
}

static HRESULT print_slideshow(IDesktopWallpaper *desktop) {
    IShellItemArray *items=NULL;
    DESKTOP_SLIDESHOW_OPTIONS options=0;
    UINT interval=0;
    DWORD count=0;
    HRESULT result=IDesktopWallpaper_GetSlideshowOptions(desktop,&options,&interval);
    if (SUCCEEDED(result)) result=IDesktopWallpaper_GetSlideshow(desktop,&items);
    if (SUCCEEDED(result)) result=items?IShellItemArray_GetCount(items,&count):E_FAIL;
    if (SUCCEEDED(result) && !count) result=E_FAIL;
    if (SUCCEEDED(result)) printf("%u %u %lu\n",(unsigned)options,interval,(unsigned long)count);
    for (DWORD index=0; SUCCEEDED(result) && index<count; index++) {
        IShellItem *item=NULL;
        PWSTR source=NULL;
        result=IShellItemArray_GetItemAt(items,index,&item);
        if (SUCCEEDED(result)) result=IShellItem_GetDisplayName(item,SIGDN_FILESYSPATH,&source);
        if (SUCCEEDED(result) && (!source || GetFileAttributesW(source)==INVALID_FILE_ATTRIBUTES)) {
            result=HRESULT_FROM_WIN32(ERROR_FILE_NOT_FOUND);
        }
        if (SUCCEEDED(result)) line(source);
        CoTaskMemFree(source);
        if (item) IShellItem_Release(item);
    }
    if (items) IShellItemArray_Release(items);
    if (FAILED(result)) fprintf(stderr,"SLIDESHOW_READ ");
    return result;
}

// Read the locally saved UTF-16 path list without embedding paths in a shell command line.
static HRESULT restore_slideshow(IDesktopWallpaper *desktop,const WCHAR *list,
                                 DESKTOP_SLIDESHOW_OPTIONS options,UINT interval,
                                 DESKTOP_WALLPAPER_POSITION position) {
    FILE *file=_wfopen(list,L"rb");
    if (!file) return HRESULT_FROM_WIN32(ERROR_FILE_NOT_FOUND);
    if (fseek(file,0,SEEK_END)!=0) { fclose(file); return E_FAIL; }
    long size=ftell(file);
    if (size<=0 || size%sizeof(WCHAR) || size>16*1024*1024 || fseek(file,0,SEEK_SET)!=0) {
        fclose(file);
        return E_INVALIDARG;
    }
    size_t length=(size_t)size/sizeof(WCHAR);
    WCHAR *paths=calloc(length+1,sizeof(*paths));
    if (!paths) { fclose(file); return E_OUTOFMEMORY; }
    size_t read=fread(paths,sizeof(*paths),length,file);
    fclose(file);
    if (read!=length || wcslen(paths)!=length) { free(paths); return E_INVALIDARG; }

    UINT count=1;
    for (size_t i=0; i<length; i++) if (paths[i]==L'\n') count++;
    PIDLIST_ABSOLUTE *ids=calloc(count,sizeof(*ids));
    HRESULT result=ids?S_OK:E_OUTOFMEMORY;
    WCHAR *source=paths;
    for (UINT i=0; SUCCEEDED(result) && i<count; i++) {
        WCHAR *next=wcschr(source,L'\n');
        if (next) *next=L'\0';
        if (!*source || GetFileAttributesW(source)==INVALID_FILE_ATTRIBUTES) {
            result=HRESULT_FROM_WIN32(ERROR_FILE_NOT_FOUND);
        } else {
            result=SHParseDisplayName(source,NULL,&ids[i],0,NULL);
        }
        source=next?next+1:NULL;
    }

    IShellItemArray *items=NULL;
    if (SUCCEEDED(result)) result=SHCreateShellItemArrayFromIDLists(count,(PCIDLIST_ABSOLUTE *)ids,&items);
    if (SUCCEEDED(result)) result=IDesktopWallpaper_SetSlideshow(desktop,items);
    if (SUCCEEDED(result)) result=IDesktopWallpaper_SetSlideshowOptions(desktop,options,interval);
    if (SUCCEEDED(result)) result=IDesktopWallpaper_SetPosition(desktop,position);
    if (SUCCEEDED(result)) {
        DESKTOP_SLIDESHOW_STATE state;
        result=IDesktopWallpaper_GetStatus(desktop,&state);
        if (SUCCEEDED(result) && !(state&DSS_SLIDESHOW)) result=HRESULT_FROM_WIN32(ERROR_RETRY);
    }
    if (items) IShellItemArray_Release(items);
    if (ids) for (UINT i=0; i<count; i++) CoTaskMemFree(ids[i]);
    free(ids);
    free(paths);
    return result;
}

static HRESULT operation(IDesktopWallpaper *d,int argc,wchar_t **argv) {
    UINT count=0;
    HRESULT r=IDesktopWallpaper_GetMonitorDevicePathCount(d,&count);
    if (FAILED(r)) return r;
    PWSTR selected=NULL;
    int inspect=!wcscmp(argv[1],L"inspect") && argc==2;
    int set=!wcscmp(argv[1],L"set") && argc==4;
    int solid=!wcscmp(argv[1],L"solid") && argc==4;
    int slideshow=!wcscmp(argv[1],L"restore-slideshow") && argc==7;
    if (!inspect && !set && !solid && !slideshow) return E_INVALIDARG;
    UINT connected=0;
    for (UINT i=0; i<count; i++) {
        PWSTR id=NULL;
        RECT rect;
        if (FAILED(IDesktopWallpaper_GetMonitorDevicePathAt(d,i,&id)) || !id) continue;
        if (IDesktopWallpaper_GetMonitorRECT(d,id,&rect)==S_OK) {
            connected++;
            if (!selected && (inspect ? (rect.left==0 && rect.top==0) : !_wcsicmp(id,argv[2]))) {
                selected=id;
                continue;
            }
        }
        CoTaskMemFree(id);
    }
    if (!selected) return HRESULT_FROM_WIN32(ERROR_NOT_FOUND);
    if (inspect) {
        PWSTR wallpaper=NULL;
        DESKTOP_SLIDESHOW_STATE state=0;
        DESKTOP_WALLPAPER_POSITION pos=0;
        COLORREF color=0;
        r=IDesktopWallpaper_GetStatus(d,&state);
        if (SUCCEEDED(r)) r=IDesktopWallpaper_GetPosition(d,&pos);
        if (SUCCEEDED(r)) r=IDesktopWallpaper_GetBackgroundColor(d,&color);
        WCHAR alternate[MAX_PATH+1]={0};
        int use_alternate=0;
        if (SUCCEEDED(r) && !(state&DSS_SLIDESHOW)) {
            r=IDesktopWallpaper_GetWallpaper(d,selected,&wallpaper);
            // The compatibility API has no monitor argument. Only use it for one monitor.
            if (connected==1 && (state&DSS_ENABLED) && !(state&(DSS_SLIDESHOW|DSS_DISABLED_BY_REMOTE_SESSION)) &&
                !is_photo_file(wallpaper) && SystemParametersInfoW(SPI_GETDESKWALLPAPER,MAX_PATH+1,alternate,0) &&
                is_photo_file(alternate)) {
                use_alternate=1;
                r=S_OK;
            }
        }
        if (SUCCEEDED(r)) {
            line(selected);
            line(use_alternate?alternate:wallpaper);
            printf("%d %u %lu %d\n", (int)state,connected,(unsigned long)color,(int)pos);
            if ((state&DSS_SLIDESHOW) && !(state&DSS_DISABLED_BY_REMOTE_SESSION) && connected==1) r=print_slideshow(d);
        }
        CoTaskMemFree(wallpaper);
    } else if (slideshow) {
        if (connected!=1) r=HRESULT_FROM_WIN32(ERROR_NOT_SUPPORTED);
        else r=restore_slideshow(d,argv[3],wcstoul(argv[4],NULL,10),wcstoul(argv[5],NULL,10),wcstoul(argv[6],NULL,10));
    } else if (solid) {
        if (connected!=1) r=E_INVALIDARG;
        else {
            r=IDesktopWallpaper_SetBackgroundColor(d,wcstoul(argv[3],NULL,10));
            if (SUCCEEDED(r)) r=IDesktopWallpaper_Enable(d,FALSE);
        }
    } else {
        DESKTOP_WALLPAPER_POSITION position=DWPOS_CENTER;
        DESKTOP_SLIDESHOW_STATE state=0;
        r=IDesktopWallpaper_GetPosition(d,&position);
        if (SUCCEEDED(r)) r=IDesktopWallpaper_GetStatus(d,&state);
        int global=position==DWPOS_SPAN || (state&DSS_SLIDESHOW);
        if (SUCCEEDED(r)) {
            if (global && connected!=1) r=HRESULT_FROM_WIN32(ERROR_NOT_SUPPORTED);
            else if (!is_photo_file(argv[3])) r=HRESULT_FROM_WIN32(ERROR_FILE_NOT_FOUND);
            else r=IDesktopWallpaper_SetWallpaper(d,global?NULL:selected,argv[3]);
        }
        if (SUCCEEDED(r)) {
            // Explorer can update the reported path shortly after accepting the request.
            for (int attempt=0; attempt<8; attempt++) {
                if (attempt>0) Sleep(125);
                PWSTR result=NULL;
                HRESULT queried=IDesktopWallpaper_GetWallpaper(d,selected,&result);
                int verified=SUCCEEDED(queried) && result && !_wcsicmp(result,argv[3]);
                CoTaskMemFree(result);
                if (verified && (state&DSS_SLIDESHOW)) {
                    DESKTOP_SLIDESHOW_STATE active;
                    queried=IDesktopWallpaper_GetStatus(d,&active);
                    verified=SUCCEEDED(queried) && !(active&DSS_SLIDESHOW);
                }
                if (verified) break;
                if (attempt==7) {
                    fprintf(stderr,"VERIFY_WALLPAPER ");
                    r=FAILED(queried)?queried:HRESULT_FROM_WIN32(ERROR_RETRY);
                }
            }
        }
    }
    CoTaskMemFree(selected);
    return r;
}
static HRESULT print_icon_png(const WCHAR *file,int index) {
    HICON icon=NULL;
    HRESULT result=SHDefExtractIconW(file,index,0,&icon,NULL,96);
    if (FAILED(result)) return result;
    if (!icon) return HRESULT_FROM_WIN32(ERROR_RESOURCE_DATA_NOT_FOUND);
    IWICImagingFactory *factory=NULL;
    IWICBitmap *bitmap=NULL;
    IWICBitmapEncoder *encoder=NULL;
    IWICBitmapFrameEncode *frame=NULL;
    IStream *stream=NULL;
    result=CoCreateInstance(&CLSID_WICImagingFactory,NULL,CLSCTX_INPROC_SERVER,&IID_IWICImagingFactory,(void **)&factory);
    if (SUCCEEDED(result)) result=IWICImagingFactory_CreateBitmapFromHICON(factory,icon,&bitmap);
    if (SUCCEEDED(result)) result=IWICImagingFactory_CreateEncoder(factory,&GUID_ContainerFormatPng,NULL,&encoder);
    if (SUCCEEDED(result)) result=CreateStreamOnHGlobal(NULL,TRUE,&stream);
    if (SUCCEEDED(result)) result=IWICBitmapEncoder_Initialize(encoder,stream,WICBitmapEncoderNoCache);
    if (SUCCEEDED(result)) result=IWICBitmapEncoder_CreateNewFrame(encoder,&frame,NULL);
    if (SUCCEEDED(result)) result=IWICBitmapFrameEncode_Initialize(frame,NULL);
    if (SUCCEEDED(result)) result=IWICBitmapFrameEncode_WriteSource(frame,(IWICBitmapSource *)bitmap,NULL);
    if (SUCCEEDED(result)) result=IWICBitmapFrameEncode_Commit(frame);
    if (SUCCEEDED(result)) result=IWICBitmapEncoder_Commit(encoder);
    if (SUCCEEDED(result)) {
        STATSTG info;
        HGLOBAL memory=NULL;
        result=IStream_Stat(stream,&info,STATFLAG_NONAME);
        if (SUCCEEDED(result)) result=GetHGlobalFromStream(stream,&memory);
        if (SUCCEEDED(result)) {
            const unsigned char *bytes=GlobalLock(memory);
            if (!bytes || info.cbSize.QuadPart>1024*1024) result=E_FAIL;
            else for (size_t n=0;n<info.cbSize.QuadPart;n++) printf("%02x",(unsigned)bytes[n]);
            if (bytes) GlobalUnlock(memory);
        }
    }
    if (frame) IWICBitmapFrameEncode_Release(frame);
    if (encoder) IWICBitmapEncoder_Release(encoder);
    if (stream) IStream_Release(stream);
    if (bitmap) IWICBitmap_Release(bitmap);
    if (factory) IWICImagingFactory_Release(factory);
    DestroyIcon(icon);
    return result;
}

int wmain(int argc,wchar_t **argv) {
    if (argc<2) return 2;
    SetProcessDpiAwarenessContext(DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2);
    if (!wcscmp(argv[1],L"watch") && (argc==3 || argc==4)) {
        HWND dock=argc==4?(HWND)(uintptr_t)wcstoull(argv[3],NULL,16):NULL;
        return watch(wcstoul(argv[2],NULL,10),dock);
    }
    if (!wcscmp(argv[1],L"place-dock") && argc==8) {
        RECT bounds={wcstol(argv[4],NULL,10),wcstol(argv[5],NULL,10),wcstol(argv[6],NULL,10),wcstol(argv[7],NULL,10)};
        return place_desktop_dock(wcstoul(argv[2],NULL,10),(HWND)(uintptr_t)wcstoull(argv[3],NULL,16),bounds);
    }
    HRESULT r=CoInitializeEx(NULL,COINIT_APARTMENTTHREADED);
    if (FAILED(r)) return 3;
    IDesktopWallpaper *d=NULL;
    if (!wcscmp(argv[1],L"icon") && argc==4) {
        r=print_icon_png(argv[2],wcstol(argv[3],NULL,10));
    } else {
        r=CoCreateInstance(&CLSID_DesktopWallpaper,NULL,CLSCTX_ALL,&IID_IDesktopWallpaper,(void**)&d);
        if (SUCCEEDED(r)) {
            r=operation(d,argc,argv);
            IDesktopWallpaper_Release(d);
        }
    }
    CoUninitialize();
    if (FAILED(r)) { fprintf(stderr,"HRESULT 0x%08lX\n",(unsigned long)r); return 4; }
    return 0;
}
