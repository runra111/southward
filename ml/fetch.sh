#!/bin/sh
# Download the open training data into data/raw (about 900 MB, not committed).
cd "$(dirname "$0")/../data/raw" || exit 1
curl -sL --retry 5 -C - -o Hp30.txt "https://kp.gfz.de/fileadmin/files_for_gfz_cms/Hp30_ap30_complete_series.txt"
curl -sL --retry 5 -o Kp.txt "https://kp.gfz.de/fileadmin/files_for_gfz_cms/Kp_ap_since_1932.txt"
curl -sL --retry 5 -o omni_format.txt "https://spdf.gsfc.nasa.gov/pub/data/omni/high_res_omni/hroformat.txt"
for y in $(seq 1998 2026); do
  [ -s "omni5_$y.done" ] || { curl -sL --retry 5 -o "omni5_$y.asc" "https://spdf.gsfc.nasa.gov/pub/data/omni/high_res_omni/omni_5min$y.asc" && echo ok > "omni5_$y.done"; echo "$y $(wc -c < "omni5_$y.asc")"; }
  curl -sL --retry 5 -o "omni2_$y.dat" "https://spdf.gsfc.nasa.gov/pub/data/omni/low_res_omni/omni2_$y.dat"
done
echo complete
