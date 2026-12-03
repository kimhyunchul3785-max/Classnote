package kr.chaenglish.student;

import org.json.JSONArray;
import org.json.JSONObject;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Paths;

public final class NativeDemoCheck {
    private static JSONObject read(String path) throws Exception {
        return new JSONObject(new String(Files.readAllBytes(Paths.get(path)),StandardCharsets.UTF_8));
    }
    public static void main(String[] args) throws Exception {
        JSONObject input=read(args[1]);
        String date=input.getString("date"), clock=date+"T12:00", timestamp=date+"T03:00:00.000Z";
        JSONObject state=NativeDemo.seed(read(args[0]),date);
        JSONObject result=new JSONObject().put("initial",new JSONObject(state.toString()));
        JSONObject full=NativeData.byId(state,"slots","demo-slot-03");
        full.put("remaining",0).put("reserved",full.getInt("capacity"));
        JSONArray commands=input.getJSONArray("commands"),success=new JSONArray();
        for(int i=0;i<commands.length();i++){
            String before=state.toString();
            try { NativeDemo.mutate(state,commands.getJSONObject(i),clock,timestamp); success.put(true); }
            catch(IllegalArgumentException expected) {
                success.put(false);
                if(!before.equals(state.toString())) throw new AssertionError("Failed mutation changed state");
            }
        }
        result.put("final",state).put("success",success);
        System.out.println(result);
    }
}
