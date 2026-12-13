using System;
using System.IO;
using UndertaleModLib.Util;
EnsureDataLoaded();
string root = "/Users/william/pcr_re/sprites_dump";
using (var tw = new TextureWorker()) {
  foreach (var n in new[]{"sp_car","sp_car_front","sp_car_rear","sp_rims","sp_tire_0","sp_wheelwell","sp_rimshadow"}) {
    var s = Data.Sprites.ByName(n);
    var dir = Path.Combine(root, n); Directory.CreateDirectory(dir);
    for (int i = 0; i < s.Textures.Count; i++) tw.ExportAsPNG(s.Textures[i].Texture, Path.Combine(dir, i.ToString("000") + ".png"), null, true);
    Console.WriteLine(n + " frames=" + s.Textures.Count + " size=" + s.Width + "x" + s.Height + " origin=" + s.OriginX + "," + s.OriginY);
  }
}
